[CmdletBinding()]
param(
    [switch]$Start,
    [switch]$RunPostgresIntegrationTests
)

$ErrorActionPreference = 'Stop'
$script:EnvironmentBackup = @{}
$script:TestProjectRef = $null
$script:ProductionProjectRef = $null
$script:ProjectReferencesVerified = $false
$script:PreflightPassed = $false
$script:ExitCode = 0
$script:DiagnosticLogWriter = $null
$script:DiagnosticLogPath = $null
$script:DiagnosticSensitiveValues = $null

function Stop-Phase12Preflight {
    param([string]$Reason)
    throw "PHASE12_PREFLIGHT:$Reason"
}

function Read-MaskedProjectReference {
    param([string]$Prompt)

    $secureValue = $null
    $valuePointer = [IntPtr]::Zero
    try {
        try {
            $secureValue = Read-Host -Prompt $Prompt -AsSecureString
        } catch {
            Stop-Phase12Preflight 'Masked project-reference input could not be captured. Run this preflight in an interactive PowerShell terminal.'
        }
        if ($null -eq $secureValue -or $secureValue.Length -eq 0) {
            Stop-Phase12Preflight 'No masked project-reference input was captured.'
        }
        if ($secureValue.Length -ne 20) {
            Stop-Phase12Preflight 'Project references must contain exactly 20 characters.'
        }

        $valuePointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureValue)
        $reference = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($valuePointer)
        if ($reference -cnotmatch '^[a-z0-9]{20}$') {
            Stop-Phase12Preflight 'Project references must contain exactly 20 lowercase letters or digits.'
        }
        return $reference
    } finally {
        if ($valuePointer -ne [IntPtr]::Zero) {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($valuePointer)
        }
        if ($null -ne $secureValue) {
            $secureValue.Dispose()
        }
    }
}

function Assert-RequiredPhase12Value {
    param(
        [string]$Value,
        [string]$Setting
    )
    if ([string]::IsNullOrWhiteSpace($Value)) {
        Stop-Phase12Preflight "$Setting is missing from backend/.env.test."
    }
}

function Get-ValidatedHttpsEndpoint {
    param(
        [string]$Value,
        [string]$Setting
    )

    try {
        $endpoint = [Uri]$Value
    } catch {
        Stop-Phase12Preflight "$Setting is not a valid HTTPS endpoint."
    }
    if ($endpoint.Scheme -ine 'https' -or
            [string]::IsNullOrWhiteSpace($endpoint.Host) -or
            ($endpoint.Port -ne 443) -or
            -not [string]::IsNullOrEmpty($endpoint.UserInfo) -or
            -not [string]::IsNullOrEmpty($endpoint.Query) -or
            -not [string]::IsNullOrEmpty($endpoint.Fragment)) {
        Stop-Phase12Preflight "$Setting is not a valid HTTPS endpoint."
    }
    return $endpoint
}

function Confirm-Phase12ProjectSeparation {
    if ($script:ProjectReferencesVerified) {
        return
    }
    if ([string]::IsNullOrWhiteSpace($script:TestProjectRef)) {
        Stop-Phase12Preflight 'The configured test project reference is unavailable.'
    }

    $script:ProductionProjectRef = Read-MaskedProjectReference `
        'Enter the known PRODUCTION Supabase project reference (masked)'
    if ([string]::Equals(
            $script:TestProjectRef,
            $script:ProductionProjectRef,
            [System.StringComparison]::Ordinal
        )) {
        Stop-Phase12Preflight 'The test and production project references must be different.'
    }
    $script:ProjectReferencesVerified = $true
}

function Get-Phase12SensitiveDiagnosticValues {
    $values = New-Object System.Collections.ArrayList
    $processVariables = [System.Environment]::GetEnvironmentVariables('Process')
    foreach ($key in $processVariables.Keys) {
        $name = [string]$key
        if ($name -match '(?i)(PASSWORD|PASSWD|SECRET|TOKEN|API[_-]?KEY|ACCESS[_-]?KEY|PRIVATE[_-]?KEY|SIGNING[_-]?KEY|CREDENTIAL|USERNAME|PROJECT[_-]?REF|SERVICE[_-]?ROLE|(?:^|_)KEY$|(?:^|_)URL$)') {
            $value = [string]$processVariables[$key]
            if (-not [string]::IsNullOrEmpty($value) -and -not $values.Contains($value)) {
                [void]$values.Add($value)
            }
        }
    }
    if ($null -ne $script:EnvironmentBackup) {
        foreach ($value in $script:EnvironmentBackup.Values) {
            $value = [string]$value
            if (-not [string]::IsNullOrEmpty($value) -and -not $values.Contains($value)) {
                [void]$values.Add($value)
            }
        }
    }

    foreach ($value in @(
        $script:TestProjectRef,
        $script:ProductionProjectRef,
        $env:USERNAME,
        $env:USER,
        $env:USERDOMAIN,
        $env:COMPUTERNAME,
        $env:HOSTNAME,
        $env:USERPROFILE,
        $env:LOCALAPPDATA
    )) {
        if (-not [string]::IsNullOrEmpty([string]$value) -and -not $values.Contains([string]$value)) {
            [void]$values.Add([string]$value)
        }
    }

    return $values.ToArray()
}

function ConvertTo-Phase12SafeRuntimeLine {
    param([object]$Entry)

    $withheld = [pscustomobject]@{
        Safe = $false
        Line = '[Phase 12 diagnostic content withheld because it could not be safely sanitized.]'
    }

    try {
        $safeLine = [string]$Entry
        foreach ($value in $script:DiagnosticSensitiveValues) {
            if (-not [string]::IsNullOrEmpty($value)) {
                $safeLine = $safeLine.Replace($value, '[REDACTED]')
                $encodedValue = [Uri]::EscapeDataString($value)
                if ($encodedValue -cne $value) {
                    $safeLine = $safeLine.Replace($encodedValue, '[REDACTED]')
                }
            }
        }

        $safeLine = [regex]::Replace($safeLine, '(?i)\bjdbc:[^\s''"<>]+', '[CONNECTION STRING REDACTED]')
        $safeLine = [regex]::Replace($safeLine, '(?i)\b[a-z][a-z0-9+.-]*://[^\s''"<>]+', '[URL REDACTED]')
        $safeLine = [regex]::Replace($safeLine, '(?i)\bBearer\s+[A-Za-z0-9._~+/-]+=*', 'Bearer [TOKEN REDACTED]')
        $safeLine = [regex]::Replace($safeLine, '(?i)\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b', '[JWT REDACTED]')
        $safeLine = [regex]::Replace($safeLine, '(?i)\b(?:sb_secret_|sb_publishable_)[A-Za-z0-9_-]+', '[API KEY REDACTED]')
        $safeLine = [regex]::Replace($safeLine, '\b(?:AKIA|ASIA)[A-Z0-9]{16}\b', '[CLOUD KEY REDACTED]')
        $safeLine = [regex]::Replace(
            $safeLine,
            '(?i)(\b(?:password|passwd|pwd|secret(?:[\s_-]?key)?|private[\s_-]?key|signing[\s_-]?key|api[\s_-]?key|service[\s_-]?role[\s_-]?key|access[\s_-]?token|refresh[\s_-]?token|id[\s_-]?token|authorization|client[\s_-]?secret|credential|username|user|hostname|host|server)\b\s*[:=]\s*)(?:"[^"]*"|''[^'']*''|[^\s,;]+)',
            '$1[REDACTED]'
        )
        $safeLine = [regex]::Replace(
            $safeLine,
            '(?i)(\b(?:user|username|hostname|host|server)\s+)(?:"[^"]+"|''[^'']+''|\S+)',
            '$1[REDACTED]'
        )
        $safeLine = [regex]::Replace($safeLine, '(?i)\b[A-Z]:\\Users\\[^\\\s]+', '[USER PATH REDACTED]')
        $safeLine = [regex]::Replace($safeLine, '(?i)\\\\[^\\\s]+\\[^\\\s]+', '[NETWORK PATH REDACTED]')
        $safeLine = [regex]::Replace($safeLine, '(?i)/home/[^/\s]+', '[USER PATH REDACTED]')
        $safeLine = [regex]::Replace($safeLine, '(?i)\blocalhost(?::\d+)?\b', '[HOST REDACTED]')
        $safeLine = [regex]::Replace($safeLine, '(?i)(\b(?:connect(?:ion)?|connecting)\s+to\s+)[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*(?::\d{1,5})?', '$1[HOST REDACTED]')
        $safeLine = [regex]::Replace($safeLine, '(?i)(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?![A-Za-z0-9._%+-])', '[IDENTITY REDACTED]')
        $safeLine = [regex]::Replace($safeLine, '(?<![A-Za-z0-9])[a-z0-9]{20}(?![A-Za-z0-9])', '[PROJECT REFERENCE REDACTED]')
        $safeLine = [regex]::Replace($safeLine, '\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\b', '[IP ADDRESS REDACTED]')
        $safeLine = [regex]::Replace($safeLine, '(?i)(?<![\w:])(?:[a-f0-9]{0,4}:){2,7}[a-f0-9]{0,4}(?![\w:])', '[IP ADDRESS REDACTED]')

        $classTokens = @{}
        $classMatches = [regex]::Matches($safeLine, '(?<![\w$])(?:[a-z_$][\w$]*\.)+[A-Z_$][\w$]*')
        for ($index = $classMatches.Count - 1; $index -ge 0; $index--) {
            $match = $classMatches[$index]
            $placeholder = "__PHASE12_TYPE_$index" + '__'
            $classTokens[$placeholder] = $match.Value
            $safeLine = $safeLine.Remove($match.Index, $match.Length).Insert($match.Index, $placeholder)
        }

        $hostMatches = [regex]::Matches(
            $safeLine,
            '(?i)(?<![\w$])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}(?::\d{1,5})?(?![\w$])'
        )
        for ($index = $hostMatches.Count - 1; $index -ge 0; $index--) {
            $match = $hostMatches[$index]
            $prefix = $safeLine.Substring(0, $match.Index)
            $isSqlIdentifier = $prefix -match '(?i)\b(?:schema|table|relation|column|function|constraint|index)\s+["'']?$'
            if (-not $isSqlIdentifier) {
                $safeLine = $safeLine.Remove($match.Index, $match.Length).Insert($match.Index, '[HOST REDACTED]')
            }
        }
        foreach ($placeholder in $classTokens.Keys) {
            $safeLine = $safeLine.Replace($placeholder, $classTokens[$placeholder])
        }

        $containsUnredactedAddressOrToken = $safeLine -match '(?i)\b(?:jdbc:|[a-z][a-z0-9+.-]*://)|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b'
        $containsOpaqueCredential = $safeLine -cmatch '\b(?!(?:V\d+__))(?=[A-Za-z0-9_+/=-]{32,}\b)(?=[A-Za-z0-9_+/=-]*[A-Z])(?=[A-Za-z0-9_+/=-]*[a-z])(?=[A-Za-z0-9_+/=-]*\d)[A-Za-z0-9_+/=-]+\b'
        if ($containsUnredactedAddressOrToken -or $containsOpaqueCredential) {
            return $withheld
        }

        return [pscustomobject]@{
            Safe = $true
            Line = $safeLine
        }
    } catch {
        return $withheld
    }
}

function Initialize-Phase12DiagnosticLog {
    param([string]$BaseDirectory)

    $fileStream = $null
    $stage = 'resolve diagnostic location'
    try {
        if ([string]::IsNullOrWhiteSpace($BaseDirectory)) {
            if ([string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
                throw 'Local application data directory is unavailable.'
            }
            $BaseDirectory = Join-Path $env:LOCALAPPDATA 'Vistara\Phase12\diagnostics'
        }

        $fullDirectory = [System.IO.Path]::GetFullPath($BaseDirectory)
        $launcherDirectory = if ([string]::IsNullOrWhiteSpace($PSScriptRoot)) {
            (Get-Location).Path
        } else {
            $PSScriptRoot
        }
        $repositoryRoot = [System.IO.Path]::GetFullPath((Join-Path $launcherDirectory '..')).TrimEnd('\') + '\'
        if ($fullDirectory.StartsWith($repositoryRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
            throw 'Diagnostic storage must be outside the repository.'
        }

        $stage = 'create diagnostic parent directory'
        [void][System.IO.Directory]::CreateDirectory($fullDirectory)
        $stage = 'verify diagnostic parent directory permissions'
        $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
        $directoryAcl = Get-Acl -LiteralPath $fullDirectory -ErrorAction Stop
        $stage = 'verify diagnostic directory owner'
        if (-not $directoryAcl.GetOwner([System.Security.Principal.SecurityIdentifier]).Equals($identity.User)) {
            throw 'The diagnostic parent directory is not owned by the current user.'
        }
        $stage = 'verify diagnostic parent write access'
        $allowedWriteSids = @($identity.User.Value, 'S-1-5-18', 'S-1-5-32-544', 'S-1-3-0')
        $writeRights = [System.Security.AccessControl.FileSystemRights]::WriteData -bor
            [System.Security.AccessControl.FileSystemRights]::AppendData -bor
            [System.Security.AccessControl.FileSystemRights]::WriteAttributes -bor
            [System.Security.AccessControl.FileSystemRights]::WriteExtendedAttributes -bor
            [System.Security.AccessControl.FileSystemRights]::Delete -bor
            [System.Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles -bor
            [System.Security.AccessControl.FileSystemRights]::ChangePermissions -bor
            [System.Security.AccessControl.FileSystemRights]::TakeOwnership
        foreach ($accessRule in $directoryAcl.Access) {
            if ($accessRule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and
                    (($accessRule.FileSystemRights -band $writeRights) -ne 0)) {
                $sid = $accessRule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value
                if ($allowedWriteSids -notcontains $sid) {
                    throw 'The diagnostic parent directory allows another principal to write files.'
                }
            }
        }

        $stage = 'create private per-run directory'
        $runDirectory = Join-Path $fullDirectory ([guid]::NewGuid().ToString('N'))
        $runAcl = [System.Security.AccessControl.DirectorySecurity]::new()
        $runAcl.SetAccessRuleProtection($true, $false)
        $userRule = [System.Security.AccessControl.FileSystemAccessRule]::new(
            $identity.User,
            [System.Security.AccessControl.FileSystemRights]::FullControl,
            [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit,
            [System.Security.AccessControl.PropagationFlags]::None,
            [System.Security.AccessControl.AccessControlType]::Allow
        )
        $runAcl.AddAccessRule($userRule)
        [void][System.IO.Directory]::CreateDirectory($runDirectory, $runAcl)
        $runDirectoryAcl = Get-Acl -LiteralPath $runDirectory -ErrorAction Stop
        if (-not $runDirectoryAcl.GetOwner([System.Security.Principal.SecurityIdentifier]).Equals($identity.User)) {
            throw 'The per-run diagnostic directory is not owned by the current user.'
        }
        foreach ($accessRule in $runDirectoryAcl.Access) {
            if ($accessRule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow) {
                $sid = $accessRule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value
                if ($sid -ne $identity.User.Value) {
                    throw 'The per-run diagnostic directory grants access to another principal.'
                }
            }
        }

        $stage = 'create per-run diagnostic file'
        $logName = 'phase12-startup-{0}-{1}.log' -f (Get-Date -Format 'yyyyMMdd-HHmmssfff'), [guid]::NewGuid().ToString('N')
        $logPath = Join-Path $runDirectory $logName
        $fileStream = [System.IO.File]::Open(
            $logPath,
            [System.IO.FileMode]::CreateNew,
            [System.IO.FileAccess]::Write,
            [System.IO.FileShare]::ReadWrite
        )
        $encoding = [System.Text.UTF8Encoding]::new($false)
        $script:DiagnosticLogWriter = [System.IO.StreamWriter]::new($fileStream, $encoding)
        $script:DiagnosticLogWriter.AutoFlush = $true
        $script:DiagnosticLogPath = $logPath
        $stage = 'prepare in-memory redaction values'
        $script:DiagnosticSensitiveValues = @(Get-Phase12SensitiveDiagnosticValues)
    } catch {
        $failureType = $_.Exception.GetType().Name
        if ($null -ne $script:DiagnosticLogWriter) {
            $script:DiagnosticLogWriter.Dispose()
            $script:DiagnosticLogWriter = $null
        } elseif ($null -ne $fileStream) {
            $fileStream.Dispose()
        }
        throw "PHASE12_DIAGNOSTICS:Private sanitized diagnostic storage could not be initialized ($stage; $failureType); the operation was not started."
    }
}

function Write-Phase12SafeRuntimeOutput {
    param([object]$Entry)

    if ($null -eq $script:DiagnosticLogWriter) {
        throw 'PHASE12_DIAGNOSTICS:Sanitized diagnostic storage is unavailable; the operation was stopped.'
    }

    $result = ConvertTo-Phase12SafeRuntimeLine $Entry
    $safeLine = if ($result.Safe) {
        $result.Line
    } else {
        '[Phase 12 diagnostic content withheld because it could not be safely sanitized.]'
    }

    try {
        $script:DiagnosticLogWriter.WriteLine($safeLine)
        $script:DiagnosticLogWriter.Flush()
        ([System.IO.FileStream]$script:DiagnosticLogWriter.BaseStream).Flush($true)
        [Console]::Out.WriteLine($safeLine)
        [Console]::Out.Flush()
    } catch {
        throw 'PHASE12_DIAGNOSTICS:Sanitized diagnostics could not be persisted; the operation was stopped.'
    }
}

function Close-Phase12DiagnosticLog {
    if ($null -ne $script:DiagnosticLogWriter) {
        try {
            $script:DiagnosticLogWriter.Flush()
            ([System.IO.FileStream]$script:DiagnosticLogWriter.BaseStream).Flush($true)
            $script:DiagnosticLogWriter.Dispose()
        } catch {
            $script:DiagnosticLogWriter = $null
            throw 'PHASE12_DIAGNOSTICS:Sanitized diagnostics could not be finalized.'
        }
    }
    $script:DiagnosticLogWriter = $null
    $script:DiagnosticLogPath = $null
    $script:DiagnosticSensitiveValues = $null
}

function Assert-Phase12ProfileConfiguration {
    $profilePath = Join-Path $PSScriptRoot 'src\main\resources\application-phase12-test.yml'
    $basePath = Join-Path $PSScriptRoot 'src\main\resources\application.yml'
    if (-not (Test-Path -LiteralPath $profilePath -PathType Leaf) -or
            -not (Test-Path -LiteralPath $basePath -PathType Leaf)) {
        Stop-Phase12Preflight 'The backend profile configuration is missing.'
    }

    $profileText = Get-Content -LiteralPath $profilePath -Raw -ErrorAction Stop
    $baseText = Get-Content -LiteralPath $basePath -Raw -ErrorAction Stop
    $requiredProfilePatterns = @(
        '(?m)^    url: \$\{SPRING_DATASOURCE_URL\}\s*$',
        '(?m)^    username: \$\{SPRING_DATASOURCE_USERNAME\}\s*$',
        '(?m)^    password: \$\{SPRING_DATASOURCE_PASSWORD\}\s*$',
        '(?m)^    enabled: true\s*$',
        '(?m)^    locations: classpath:db/migration\s*$',
        '(?m)^    baseline-on-migrate: false\s*$',
        '(?m)^    validate-on-migrate: true\s*$',
        '(?m)^    confirmation: \$\{VISTARA_TEST_ENVIRONMENT_CONFIRMED:false\}\s*$',
        '(?m)^    project-ref: \$\{VISTARA_TEST_SUPABASE_PROJECT_REF:\}\s*$',
        '(?m)^    production-project-ref: \$\{VISTARA_PRODUCTION_SUPABASE_PROJECT_REF:\}\s*$',
        '(?m)^    url: \$\{SUPABASE_URL\}\s*$',
        '(?m)^    service-role-key: \$\{SUPABASE_SERVICE_ROLE_KEY\}\s*$',
        '(?m)^      issuer-uri: \$\{SUPABASE_JWT_ISSUER_URI\}\s*$',
        '(?m)^      jwks-uri: \$\{SUPABASE_JWKS_URI\}\s*$',
        '(?m)^      audience: \$\{SUPABASE_JWT_AUDIENCE\}\s*$',
        '(?m)^      enabled: false\s*$'
    )
    foreach ($pattern in $requiredProfilePatterns) {
        if ($profileText -notmatch $pattern) {
            Stop-Phase12Preflight 'The phase12-test profile no longer has its required datasource, Flyway, or admin-bootstrap settings.'
        }
    }
    if ($baseText -notmatch '(?m)^    driver-class-name: org\.postgresql\.Driver\s*$') {
        Stop-Phase12Preflight 'The backend does not configure the PostgreSQL JDBC driver.'
    }

    $hikariSection = [regex]::Match(
        $baseText,
        '(?m)^    hikari:[ \t]*\r?\n(?<body>(?:^[ \t]{6,}[^\r\n]*(?:\r?\n|$))*)'
    )
    $allowedHikariKeys = @(
        'pool-name',
        'maximum-pool-size',
        'minimum-idle',
        'connection-timeout',
        'idle-timeout',
        'max-lifetime',
        'keepalive-time',
        'leak-detection-threshold',
        'connection-test-query'
    )
    if (-not $hikariSection.Success) {
        Stop-Phase12Preflight 'The default Hikari datasource configuration is missing.'
    }
    $hikariKeys = [regex]::Matches($hikariSection.Groups['body'].Value, '(?m)^[ \t]{6}([A-Za-z0-9_-]+)\s*:')
    if ($hikariKeys.Count -ne $allowedHikariKeys.Count) {
        Stop-Phase12Preflight 'The default Hikari configuration contains an alternate datasource route.'
    }
    foreach ($match in $hikariKeys) {
        if ($allowedHikariKeys -cnotcontains $match.Groups[1].Value) {
            Stop-Phase12Preflight 'The default Hikari configuration contains an alternate datasource route.'
        }
    }

    $flywaySection = [regex]::Match(
        $profileText,
        '(?m)^  flyway:[ \t]*\r?\n(?<body>(?:^[ \t]{4,}[^\r\n]*(?:\r?\n|$))*)'
    )
    if (-not $flywaySection.Success) {
        Stop-Phase12Preflight 'The phase12-test Flyway configuration is missing.'
    }
    $allowedFlywayKeys = @('enabled', 'locations', 'baseline-on-migrate', 'validate-on-migrate')
    $flywayKeys = [regex]::Matches($flywaySection.Groups['body'].Value, '(?m)^[ \t]{4}([A-Za-z0-9_-]+)\s*:')
    if ($flywayKeys.Count -ne $allowedFlywayKeys.Count) {
        Stop-Phase12Preflight 'The phase12-test profile contains an alternate Flyway configuration.'
    }
    foreach ($match in $flywayKeys) {
        if ($allowedFlywayKeys -cnotcontains $match.Groups[1].Value) {
            Stop-Phase12Preflight 'The phase12-test profile contains an alternate Flyway configuration.'
        }
    }
    if ($profileText -match '(?im)^\s+(jdbc-url|driver-class-name|data-source-jndi|data-source-jndi-name|data-source-class-name|data-source-properties|jndi-name|type)\s*:') {
        Stop-Phase12Preflight 'The phase12-test profile contains an alternate datasource route.'
    }
}

function Assert-Phase12DatasourceUrl {
    param(
        [string]$JdbcUrl,
        [string]$Username,
        [string]$Password,
        [string]$TestProjectRef
    )

    if (-not $JdbcUrl.StartsWith('jdbc:postgresql://', [System.StringComparison]::Ordinal)) {
        Stop-Phase12Preflight 'The datasource must use the approved PostgreSQL session-pooler URL form.'
    }

    try {
        $datasourceUri = [Uri]$JdbcUrl.Substring(5)
    } catch {
        Stop-Phase12Preflight 'The datasource URL is malformed.'
    }
    if ($datasourceUri.Scheme -ine 'postgresql' -or
            $datasourceUri.Host -notmatch '^aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$' -or
            $datasourceUri.Port -ne 5432 -or
            -not [string]::IsNullOrEmpty($datasourceUri.UserInfo) -or
            -not [string]::IsNullOrEmpty($datasourceUri.Fragment) -or
            $datasourceUri.AbsolutePath -cne '/postgres' -or
            [string]::IsNullOrEmpty($datasourceUri.Query)) {
        Stop-Phase12Preflight 'The datasource is not the approved TLS-protected Supabase session-pooler database.'
    }

    $queryParameters = @{}
    foreach ($component in $datasourceUri.Query.Substring(1).Split('&')) {
        $separator = $component.IndexOf('=')
        if ($separator -le 0) {
            Stop-Phase12Preflight 'The datasource URL query parameters are malformed.'
        }

        $name = $component.Substring(0, $separator)
        $encodedValue = $component.Substring($separator + 1)
        if ($name -cnotin @('sslmode', 'user', 'password') -or
                $queryParameters.ContainsKey($name) -or
                [string]::IsNullOrEmpty($encodedValue) -or
                $encodedValue -match '%(?![0-9A-Fa-f]{2})') {
            Stop-Phase12Preflight 'The datasource URL query parameters are not approved.'
        }

        try {
            $queryValue = [Uri]::UnescapeDataString($encodedValue.Replace('+', ' '))
        } catch {
            Stop-Phase12Preflight 'The datasource URL query parameters are malformed.'
        }
        if ([string]::IsNullOrWhiteSpace($queryValue)) {
            Stop-Phase12Preflight 'The datasource URL query parameters are not approved.'
        }
        $queryParameters[$name] = $queryValue
    }

    if ($queryParameters['sslmode'] -cne 'require') {
        Stop-Phase12Preflight 'The datasource must require TLS.'
    }

    $expectedUsername = "postgres.$TestProjectRef"
    if ($Username -cne $expectedUsername) {
        Stop-Phase12Preflight 'The datasource username is not bound to the configured test project.'
    }

    $hasEmbeddedUsername = $queryParameters.ContainsKey('user')
    $hasEmbeddedPassword = $queryParameters.ContainsKey('password')
    if ($hasEmbeddedUsername -ne $hasEmbeddedPassword) {
        Stop-Phase12Preflight 'Embedded datasource username and password must be provided together.'
    }
    if ($hasEmbeddedUsername -and
            (-not [string]::Equals(
                $queryParameters['user'],
                $expectedUsername,
                [System.StringComparison]::Ordinal
            ) -or
            -not [string]::Equals(
                $queryParameters['password'],
                $Password,
                [System.StringComparison]::Ordinal
            ))) {
        Stop-Phase12Preflight 'Embedded datasource credentials must match the validated test datasource credentials.'
    }
}

function Invoke-Phase12Preflight {
    $envFile = Join-Path $PSScriptRoot '.env.test'
    if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) {
        Stop-Phase12Preflight 'backend/.env.test is required.'
    }

    $requiredFileVariables = @(
        'SPRING_DATASOURCE_URL',
        'SPRING_DATASOURCE_USERNAME',
        'SPRING_DATASOURCE_PASSWORD',
        'SUPABASE_URL',
        'SUPABASE_SERVICE_ROLE_KEY',
        'SUPABASE_JWT_ISSUER_URI',
        'SUPABASE_JWKS_URI',
        'SUPABASE_JWT_AUDIENCE'
    )
    $forbiddenVariables = @(
        'SPRING_FLYWAY_URL',
        'SPRING_FLYWAY_USER',
        'SPRING_FLYWAY_PASSWORD',
        'SPRING_FLYWAY_DRIVER_CLASS_NAME',
        'SPRING_FLYWAY_LOCATIONS',
        'SPRING_FLYWAY_ENABLED',
        'SPRING_FLYWAY_BASELINE_ON_MIGRATE',
        'SPRING_FLYWAY_VALIDATE_ON_MIGRATE',
        'SPRING_FLYWAY_SCHEMAS',
        'SPRING_FLYWAY_DEFAULT_SCHEMA',
        'SPRING_FLYWAY_TARGET',
        'SPRING_FLYWAY_INIT_SQLS',
        'SPRING_DATASOURCE_DRIVER_CLASS_NAME',
        'SPRING_DATASOURCE_HIKARI_JDBC_URL',
        'SPRING_DATASOURCE_HIKARI_DRIVER_CLASS_NAME',
        'SPRING_DATASOURCE_HIKARI_DATA_SOURCE_JNDI',
        'SPRING_DATASOURCE_HIKARI_DATA_SOURCE_JNDI_NAME',
        'SPRING_DATASOURCE_HIKARI_DATA_SOURCE_CLASS_NAME',
        'SPRING_DATASOURCE_HIKARI_DATA_SOURCE_PROPERTIES',
        'SPRING_DATASOURCE_JNDI_NAME',
        'SPRING_DATASOURCE_TYPE',
        'VISTARA_DEV_REMOTE_DATABASE_CONFIRMED',
        'VISTARA_TEST_ENVIRONMENT_CONFIRMED',
        'VISTARA_TEST_SUPABASE_PROJECT_REF',
        'VISTARA_PRODUCTION_SUPABASE_PROJECT_REF',
        'VISTARA_PHASE12_POSTGRES_TESTS',
        'SPRING_APPLICATION_JSON',
        'SPRING_CONFIG_NAME',
        'SPRING_CONFIG_LOCATION',
        'SPRING_CONFIG_ADDITIONAL_LOCATION',
        'SPRING_CONFIG_IMPORT',
        'JAVA_TOOL_OPTIONS',
        'JDK_JAVA_OPTIONS',
        '_JAVA_OPTIONS',
        'MAVEN_OPTS',
        'MAVEN_ARGS'
    )
    $variablesToClear = @(
        'SPRING_DATASOURCE_URL',
        'SPRING_DATASOURCE_USERNAME',
        'SPRING_DATASOURCE_PASSWORD',
        'SUPABASE_URL',
        'SUPABASE_SERVICE_ROLE_KEY',
        'SUPABASE_JWT_ISSUER_URI',
        'SUPABASE_JWKS_URI',
        'SUPABASE_JWT_AUDIENCE',
        'SPRING_PROFILES_ACTIVE',
        'VISTARA_TEST_ENVIRONMENT_CONFIRMED',
        'VISTARA_TEST_SUPABASE_PROJECT_REF',
        'VISTARA_PRODUCTION_SUPABASE_PROJECT_REF',
        'VISTARA_PHASE12_POSTGRES_TESTS',
        'VISTARA_ADMIN_BOOTSTRAP_ENABLED',
        'VISTARA_ADMIN_BOOTSTRAP_EMAIL',
        'VISTARA_ADMIN_BOOTSTRAP_PASSWORD',
        'VISTARA_ADMIN_BOOTSTRAP_FULL_NAME'
    ) + $forbiddenVariables

    $inheritedVariables = [System.Environment]::GetEnvironmentVariables('Process')
    foreach ($inheritedName in $inheritedVariables.Keys) {
        $name = [string]$inheritedName
        if ($name.StartsWith(
                'SPRING_DATASOURCE_HIKARI_DATA_SOURCE_PROPERTIES_',
                [System.StringComparison]::OrdinalIgnoreCase
            )) {
            $script:EnvironmentBackup[$name] = $inheritedVariables[$inheritedName]
            [System.Environment]::SetEnvironmentVariable($name, $null, 'Process')
        }
    }
    foreach ($name in $variablesToClear) {
        if (-not $script:EnvironmentBackup.ContainsKey($name)) {
            $script:EnvironmentBackup[$name] = [System.Environment]::GetEnvironmentVariable($name, 'Process')
        }
        [System.Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }

    $loadedVariables = @{}
    $lineNumber = 0
    foreach ($line in Get-Content -LiteralPath $envFile -ErrorAction Stop) {
        $lineNumber++
        $trimmedLine = $line.Trim()
        if (-not $trimmedLine -or $trimmedLine.StartsWith('#')) {
            continue
        }
        if ($line -notmatch '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$') {
            Stop-Phase12Preflight "Invalid .env.test syntax on line $lineNumber."
        }

        $name = $Matches[1]
        if ($loadedVariables.ContainsKey($name)) {
            Stop-Phase12Preflight "Duplicate variable $name on line $lineNumber."
        }
        if ($forbiddenVariables -contains $name -or
                $name.StartsWith('SPRING_DATASOURCE_HIKARI_DATA_SOURCE_PROPERTIES_', [System.StringComparison]::OrdinalIgnoreCase)) {
            Stop-Phase12Preflight "Unsupported override variable $name is not allowed in backend/.env.test."
        }

        $value = $Matches[2].Trim()
        if ($value.Length -gt 0) {
            $first = $value[0]
            $last = $value[$value.Length - 1]
            $startsQuoted = $first -eq '"' -or $first -eq "'"
            $endsQuoted = $last -eq '"' -or $last -eq "'"
            if ($startsQuoted -or $endsQuoted) {
                if ($value.Length -lt 2 -or $first -ne $last) {
                    Stop-Phase12Preflight "Malformed quoting for variable $name on line $lineNumber."
                }
                $innerValue = $value.Substring(1, $value.Length - 2)
                if ($innerValue.Contains('"') -or $innerValue.Contains("'")) {
                    Stop-Phase12Preflight "Ambiguous quoting for variable $name on line $lineNumber."
                }
                $value = $innerValue
            } elseif ($value.Contains('"') -or $value.Contains("'")) {
                Stop-Phase12Preflight "Ambiguous quoting for variable $name on line $lineNumber."
            }
        }
        if ($name -eq 'VISTARA_ADMIN_BOOTSTRAP_ENABLED' -and
                $value -match '^(?i:true|1|yes)$') {
            Stop-Phase12Preflight 'Admin bootstrap must not be enabled for phase12-test.'
        }
        [System.Environment]::SetEnvironmentVariable($name, $value, 'Process')
        $loadedVariables[$name] = $true
    }

    foreach ($name in $requiredFileVariables) {
        if (-not $loadedVariables.ContainsKey($name) -or
                [string]::IsNullOrWhiteSpace([System.Environment]::GetEnvironmentVariable($name, 'Process'))) {
            Stop-Phase12Preflight "Required test variable $name is missing from backend/.env.test."
        }
    }

    $env:SPRING_PROFILES_ACTIVE = 'phase12-test'
    $env:VISTARA_ADMIN_BOOTSTRAP_ENABLED = 'false'
    $env:VISTARA_ADMIN_BOOTSTRAP_EMAIL = $null
    $env:VISTARA_ADMIN_BOOTSTRAP_PASSWORD = $null
    $env:VISTARA_ADMIN_BOOTSTRAP_FULL_NAME = $null
    $env:VISTARA_PHASE12_POSTGRES_TESTS = 'false'
    Assert-Phase12ProfileConfiguration

    foreach ($name in $requiredFileVariables) {
        Assert-RequiredPhase12Value ([System.Environment]::GetEnvironmentVariable($name, 'Process')) $name
    }

    $configuredSupabaseUri = Get-ValidatedHttpsEndpoint `
        ([System.Environment]::GetEnvironmentVariable('SUPABASE_URL', 'Process')) 'SUPABASE_URL'
    if ($configuredSupabaseUri.Host -cmatch '^([a-z0-9]{20})\.supabase\.co$') {
        $script:TestProjectRef = $Matches[1]
    } else {
        Stop-Phase12Preflight 'SUPABASE_URL does not identify a valid test project reference.'
    }

    $issuerUri = Get-ValidatedHttpsEndpoint `
        ([System.Environment]::GetEnvironmentVariable('SUPABASE_JWT_ISSUER_URI', 'Process')) 'SUPABASE_JWT_ISSUER_URI'
    $jwksUri = Get-ValidatedHttpsEndpoint `
        ([System.Environment]::GetEnvironmentVariable('SUPABASE_JWKS_URI', 'Process')) 'SUPABASE_JWKS_URI'
    $expectedSupabaseHost = "$($script:TestProjectRef).supabase.co"
    if ($configuredSupabaseUri.AbsolutePath -cnotin @('/', '') -or
            $issuerUri.Host -ine $expectedSupabaseHost -or
            $issuerUri.AbsolutePath -cne '/auth/v1' -or
            $jwksUri.Host -ine $expectedSupabaseHost -or
            $jwksUri.AbsolutePath -cne '/auth/v1/.well-known/jwks.json') {
        Stop-Phase12Preflight 'Supabase URL, issuer, and JWKS endpoints must belong to the configured test project.'
    }

    if ([System.Environment]::GetEnvironmentVariable('SPRING_DATASOURCE_USERNAME', 'Process') -cnotmatch
            "^postgres\.$([regex]::Escape($script:TestProjectRef))$") {
        Stop-Phase12Preflight 'The datasource username is not bound to the configured test project.'
    }

    Assert-Phase12DatasourceUrl `
        ([System.Environment]::GetEnvironmentVariable('SPRING_DATASOURCE_URL', 'Process')) `
        ([System.Environment]::GetEnvironmentVariable('SPRING_DATASOURCE_USERNAME', 'Process')) `
        ([System.Environment]::GetEnvironmentVariable('SPRING_DATASOURCE_PASSWORD', 'Process')) `
        $script:TestProjectRef

    Confirm-Phase12ProjectSeparation
    try {
        $confirmation = Read-Host -Prompt 'Type phase12-test to confirm this is a disposable test database'
    } catch {
        Stop-Phase12Preflight 'Test-environment confirmation input could not be captured. Run this preflight in an interactive PowerShell terminal.'
    }
    if ($confirmation -cne 'phase12-test') {
        Stop-Phase12Preflight 'Test-environment confirmation was not provided.'
    }

    $env:VISTARA_TEST_ENVIRONMENT_CONFIRMED = 'true'
    $env:VISTARA_TEST_SUPABASE_PROJECT_REF = $script:TestProjectRef
    $env:VISTARA_PRODUCTION_SUPABASE_PROJECT_REF = $script:ProductionProjectRef
}

function Invoke-Phase12Operations {
    Push-Location $PSScriptRoot
    try {
        & .\mvnw.cmd '-Dspring-boot.run.arguments=--verify-phase12-target' 'spring-boot:run' 2>&1 |
            ForEach-Object { Write-Phase12SafeRuntimeOutput $_ }
        if ($LASTEXITCODE -ne 0) {
            throw 'PHASE12_OPERATION:Spring target verification failed.'
        }

        if ($RunPostgresIntegrationTests) {
            $env:VISTARA_PHASE12_POSTGRES_TESTS = 'true'
            & .\mvnw.cmd '-Dtest=Phase12PostgresRlsIntegrationTest' 'test' 2>&1 |
                ForEach-Object { Write-Phase12SafeRuntimeOutput $_ }
            if ($LASTEXITCODE -ne 0) {
                throw 'PHASE12_OPERATION:Phase 12 PostgreSQL integration tests failed.'
            }
        } elseif ($Start) {
            & .\mvnw.cmd 'spring-boot:run' 2>&1 |
                ForEach-Object { Write-Phase12SafeRuntimeOutput $_ }
            if ($LASTEXITCODE -ne 0) {
                throw 'PHASE12_OPERATION:Spring Boot exited with an error.'
            }
        }
    } finally {
        Pop-Location
    }
}

try {
    if ($Start -and $RunPostgresIntegrationTests) {
        Stop-Phase12Preflight 'Choose either -Start or -RunPostgresIntegrationTests.'
    }

    Invoke-Phase12Preflight
    $script:PreflightPassed = $true
    Write-Output 'Phase 12 test preflight: PASS'
    Write-Output 'Test target: configured backend/.env.test Supabase project (reference masked).'
    Write-Output 'Active profile: phase12-test.'
    Write-Output 'Datasource, Supabase endpoint, Hikari, and Flyway isolation: PASS.'
    Write-Output 'Production/test project separation: PASS (reference masked).'

    if ($script:PreflightPassed -and ($Start -or $RunPostgresIntegrationTests)) {
        Initialize-Phase12DiagnosticLog
        try {
            Write-Phase12SafeRuntimeOutput 'Phase 12 startup diagnostics are being flushed to %LOCALAPPDATA%\Vistara\Phase12\diagnostics.'
            Invoke-Phase12Operations
        } finally {
            Close-Phase12DiagnosticLog
        }
    } else {
        Write-Output 'Execution mode: preflight only; no Maven, Java, Spring Boot, Flyway, or database connection was invoked.'
    }
} catch {
    $script:ExitCode = 1
    $message = $_.Exception.Message
    if ($message.StartsWith('PHASE12_PREFLIGHT:', [System.StringComparison]::Ordinal)) {
        Write-Output ('Phase 12 test preflight: FAIL - ' + $message.Substring('PHASE12_PREFLIGHT:'.Length))
    } elseif ($message.StartsWith('PHASE12_OPERATION:', [System.StringComparison]::Ordinal)) {
        $operationFailure = 'Phase 12 requested operation: FAIL (sanitized log under %LOCALAPPDATA%\Vistara\Phase12\diagnostics).'
        if ($null -ne $script:DiagnosticLogWriter) {
            Write-Phase12SafeRuntimeOutput $operationFailure
        } else {
            Write-Output $operationFailure
        }
    } elseif ($message.StartsWith('PHASE12_DIAGNOSTICS:', [System.StringComparison]::Ordinal)) {
        Write-Output 'Phase 12 diagnostics: FAIL (private sanitized logging was unavailable; the operation was stopped).'
    } else {
        Write-Output 'Phase 12 test preflight: FAIL (local configuration could not be validated; details suppressed).'
    }
} finally {
    foreach ($name in $script:EnvironmentBackup.Keys) {
        [System.Environment]::SetEnvironmentVariable($name, $script:EnvironmentBackup[$name], 'Process')
    }
    $script:EnvironmentBackup.Clear()
    $script:TestProjectRef = $null
    $script:ProductionProjectRef = $null
    $script:ProjectReferencesVerified = $false
    $script:DiagnosticSensitiveValues = $null
}

if ($script:ExitCode -ne 0) {
    exit $script:ExitCode
}
