import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const launcher = readFileSync(new URL('../backend/run-phase12-test.ps1', import.meta.url), 'utf8');

function functionSource(name) {
  const start = launcher.indexOf(`function ${name} {`);
  assert.notEqual(start, -1, `missing ${name}`);
  const next = launcher.indexOf('\nfunction ', start + 1);
  return launcher.slice(start, next === -1 ? launcher.length : next);
}

const preflight = functionSource('Invoke-Phase12Preflight');
const profileChecks = functionSource('Assert-Phase12ProfileConfiguration');
const projectSeparation = functionSource('Confirm-Phase12ProjectSeparation');
const sensitiveDiagnosticValues = functionSource('Get-Phase12SensitiveDiagnosticValues');
const safeRuntimeLine = functionSource('ConvertTo-Phase12SafeRuntimeLine');
const diagnosticLog = functionSource('Initialize-Phase12DiagnosticLog');
const safeRuntimeOutput = functionSource('Write-Phase12SafeRuntimeOutput');
const closeDiagnosticLog = functionSource('Close-Phase12DiagnosticLog');
const operations = functionSource('Invoke-Phase12Operations');
const mainStart = launcher.search(/\r?\ntry \{\r?\n    if \(\$Start/);
assert.notEqual(mainStart, -1, 'missing launcher entry point');
const main = launcher.slice(mainStart);
const diagnosticFunctions = [
  sensitiveDiagnosticValues,
  safeRuntimeLine,
  diagnosticLog,
  safeRuntimeOutput,
  closeDiagnosticLog,
].join('\n');
const datasourceValidation = [
  functionSource('Stop-Phase12Preflight'),
  functionSource('Assert-Phase12DatasourceUrl'),
].join('\n');

function runPowerShell(body, functions = diagnosticFunctions) {
  const command = `${functions}\n${body}`;
  const directory = mkdtempSync(join(tmpdir(), 'phase12-diagnostic-tests-'));
  const scriptPath = join(directory, 'diagnostics.test.ps1');
  try {
    writeFileSync(scriptPath, command, 'utf8');
    return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', scriptPath], {
      encoding: 'utf8',
    });
  } catch (error) {
    const failure = String(error.stderr ?? '')
      .split(/\r?\n/)
      .find((line) => line.startsWith('PHASE12_DIAGNOSTICS:'));
    const summary = failure || `exit code ${error.status ?? 'unknown'}`;
    throw new Error(`PowerShell diagnostic harness failed (${summary}).`);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('no-argument mode runs the local preflight and does not invoke runtime tools', () => {
  assert.match(main, /Invoke-Phase12Preflight\s+\$script:PreflightPassed = \$true/);
  assert.match(main, /if \(\$script:PreflightPassed -and \(\$Start -or \$RunPostgresIntegrationTests\)\)\s*\{\s*Initialize-Phase12DiagnosticLog/);
  assert.match(main, /Invoke-Phase12Operations/);
  assert.match(main, /Execution mode: preflight only; no Maven, Java, Spring Boot, Flyway, or database connection was invoked\./);
  assert.doesNotMatch(preflight, /&\s*\.\\mvnw\.cmd|&\s*java(?:\.exe)?\b|Start-Process|spring-boot:run/i);
});

test('Maven invocations are confined to the explicit-operation function and guarded by switches', () => {
  const invocations = [...launcher.matchAll(/& \.\\mvnw\.cmd/g)];
  assert.equal(invocations.length, 3);
  for (const invocation of invocations) {
    const operationStart = launcher.indexOf('function Invoke-Phase12Operations {');
    const operationEnd = mainStart;
    assert.ok(invocation.index >= operationStart && invocation.index < operationEnd);
  }
  assert.match(main, /if \(\$script:PreflightPassed -and \(\$Start -or \$RunPostgresIntegrationTests\)\)\s*\{\s*Initialize-Phase12DiagnosticLog/);
});

test('runtime output is sanitized, logged, flushed, and forwarded without keyword suppression', () => {
  assert.match(safeRuntimeOutput, /ConvertTo-Phase12SafeRuntimeLine \$Entry/);
  assert.match(safeRuntimeOutput, /DiagnosticLogWriter\.WriteLine\(\$safeLine\)/);
  assert.match(safeRuntimeOutput, /BaseStream\)\.Flush\(\$true\)/);
  assert.match(safeRuntimeOutput, /\[Console\]::Out\.WriteLine\(\$safeLine\)/);
  assert.match(safeRuntimeOutput, /diagnostic content withheld because it could not be safely sanitized/);
  assert.doesNotMatch(safeRuntimeOutput, /details suppressed|Write-Output \$line|Write-Host \$line/);
  assert.equal((operations.match(/Write-Phase12SafeRuntimeOutput \$_/g) || []).length, 3);
  assert.equal((operations.match(/2>&1\s*\|/g) || []).length, 3);
});

test('sanitizer preserves SQLSTATE, exception causes, migration failures, and safe unknown output', {
  skip: process.platform !== 'win32',
}, () => {
  const output = runPowerShell(`
$env:SPRING_DATASOURCE_PASSWORD = 'phase12-dummy-password'
$env:SPRING_DATASOURCE_USERNAME = 'phase12-dummy-user'
$env:SUPABASE_SERVICE_ROLE_KEY = 'phase12-dummy-service-key'
$env:SUPABASE_URL = 'https://abcdefghijklmnopqrst.supabase.co'
$script:TestProjectRef = 'abcdefghijklmnopqrst'
$script:ProductionProjectRef = 'zyxwvutsrqponmlkjihg'
$script:DiagnosticSensitiveValues = @(Get-Phase12SensitiveDiagnosticValues)
$lines = @(
  (ConvertTo-Phase12SafeRuntimeLine 'org.postgresql.util.PSQLException: ERROR: duplicate key value violates unique constraint; SQLSTATE 23505'),
  (ConvertTo-Phase12SafeRuntimeLine 'Caused by: org.flywaydb.core.api.FlywayException: Migration V12__direct_messaging.sql failed'),
  (ConvertTo-Phase12SafeRuntimeLine 'FlywayValidateException: Migration V11__hackathon_team_posts_and_join_requests.sql validation failed'),
  (ConvertTo-Phase12SafeRuntimeLine 'Unexpected startup diagnostic: a safe unrecognized line'),
  (ConvertTo-Phase12SafeRuntimeLine 'Connection to db.example.org failed'),
  (ConvertTo-Phase12SafeRuntimeLine 'Opaque diagnostic value: Aa01Bb23Cc45Dd67Ee89Ff01Gg23Hh45Ii67Jj89Kk01Ll23Mm45Nn67')
)
$lines | ConvertTo-Json -Compress
`);
  const lines = JSON.parse(output.trim());
  assert.equal(lines[0].Safe, true);
  assert.match(lines[0].Line, /SQLSTATE 23505/);
  assert.match(lines[0].Line, /duplicate key value violates unique constraint/);
  assert.equal(lines[1].Safe, true);
  assert.match(lines[1].Line, /Caused by: org\.flywaydb\.core\.api\.FlywayException/);
  assert.match(lines[1].Line, /V12__direct_messaging\.sql failed/);
  assert.match(lines[2].Line, /Migration V11__hackathon_team_posts_and_join_requests\.sql validation failed/);
  assert.equal(lines[3].Line, 'Unexpected startup diagnostic: a safe unrecognized line');
  assert.match(lines[4].Line, /Connection to \[HOST REDACTED\] failed/);
  assert.equal(lines[5].Safe, false);
  assert.match(lines[5].Line, /diagnostic content withheld/);
  assert.doesNotMatch(lines[5].Line, /Aa01Bb23/);
});

test('sanitizer redacts credentials, access tokens, Supabase references, and URLs', {
  skip: process.platform !== 'win32',
}, () => {
  const output = runPowerShell(`
$env:SPRING_DATASOURCE_PASSWORD = 'phase12-dummy-password'
$env:SPRING_DATASOURCE_USERNAME = 'phase12-dummy-user'
$env:SUPABASE_SERVICE_ROLE_KEY = 'phase12-dummy-service-key'
$env:SUPABASE_URL = 'https://abcdefghijklmnopqrst.supabase.co'
$script:TestProjectRef = 'abcdefghijklmnopqrst'
$script:ProductionProjectRef = 'zyxwvutsrqponmlkjihg'
$script:DiagnosticSensitiveValues = @(Get-Phase12SensitiveDiagnosticValues)
$line = 'password=phase12-dummy-password username=phase12-dummy-user JDBC=jdbc:postgresql://phase12-dummy-user:phase12-dummy-password@db.example.org:5432/postgres?sslmode=require JDBC_QUERY=jdbc:postgresql://db.example.org:5432/postgres?user=phase12-dummy-user&password=phase12-dummy-password&sslmode=require SUPABASE_URL=https://abcdefghijklmnopqrst.supabase.co Authorization=Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dummy_signature service_role_key=phase12-dummy-service-key'
ConvertTo-Phase12SafeRuntimeLine $line | ConvertTo-Json -Compress
`);
  const result = JSON.parse(output.trim());
  assert.equal(result.Safe, true);
  for (const secret of [
    'phase12-dummy-password',
    'phase12-dummy-user',
    'phase12-dummy-service-key',
    'abcdefghijklmnopqrst',
    'db.example.org',
    'eyJhbGciOiJIUzI1NiJ9',
  ]) {
    assert.equal(result.Line.includes(secret), false, `output leaked ${secret}`);
  }
  assert.match(result.Line, /CONNECTION STRING REDACTED/);
  assert.match(result.Line, /SUPABASE_URL=\[REDACTED\]/);
  assert.match(result.Line, /TOKEN REDACTED/);
});

test('diagnostic logs are private, unique, incremental, and contain no raw process output', {
  skip: process.platform !== 'win32',
}, () => {
  const output = runPowerShell(`
$testDirectory = Join-Path $env:LOCALAPPDATA ('phase12-diagnostics-' + [guid]::NewGuid().ToString('N'))
$env:SPRING_DATASOURCE_PASSWORD = 'phase12-dummy-password'
$env:SPRING_DATASOURCE_USERNAME = 'phase12-dummy-user'
$env:SUPABASE_SERVICE_ROLE_KEY = 'phase12-dummy-service-key'
$env:SUPABASE_URL = 'https://abcdefghijklmnopqrst.supabase.co'
$script:TestProjectRef = 'abcdefghijklmnopqrst'
$script:ProductionProjectRef = 'zyxwvutsrqponmlkjihg'
try {
    Initialize-Phase12DiagnosticLog -BaseDirectory $testDirectory
    Write-Phase12SafeRuntimeOutput 'Flyway migration V12__direct_messaging.sql failed; SQLSTATE 23505'
    Write-Phase12SafeRuntimeOutput 'password=phase12-dummy-password URL=https://abcdefghijklmnopqrst.supabase.co'
    Write-Phase12SafeRuntimeOutput 'JDBC_QUERY=jdbc:postgresql://db.example.org:5432/postgres?user=phase12-dummy-user&password=phase12-dummy-password&sslmode=require'
    $opaqueDiagnostic = 'Aa01Bb23Cc45Dd67Ee89Ff01Gg23Hh45Ii67Jj89Kk01Ll23Mm45Nn67'
    Write-Phase12SafeRuntimeOutput ('Unexpected token: ' + $opaqueDiagnostic)
    $readStream = [System.IO.File]::Open(
        $script:DiagnosticLogPath,
        [System.IO.FileMode]::Open,
        [System.IO.FileAccess]::Read,
        [System.IO.FileShare]::ReadWrite
    )
    $reader = [System.IO.StreamReader]::new($readStream)
    $duringWrite = $reader.ReadToEnd()
    $reader.Dispose()
    $hasIncrementalLines = $duringWrite.Contains('SQLSTATE 23505') -and $duringWrite.Contains('[REDACTED]') -and
        $duringWrite.Contains('URL=[REDACTED]') -and $duringWrite.Contains('diagnostic content withheld')
    $containsRawValues = $duringWrite.Contains('phase12-dummy-password') -or
        $duringWrite.Contains('abcdefghijklmnopqrst') -or
        $duringWrite.Contains('phase12-dummy-user') -or
        $duringWrite.Contains('phase12-dummy-service-key') -or
        $duringWrite.Contains($opaqueDiagnostic)
    $currentUserSid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $fileAcl = Get-Acl -LiteralPath $script:DiagnosticLogPath
    $fileIsPrivate = $fileAcl.GetOwner([Security.Principal.SecurityIdentifier]).Equals($currentUserSid)
    foreach ($accessRule in $fileAcl.Access) {
        if ($accessRule.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow -and
                $accessRule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value -ne $currentUserSid.Value) {
            $fileIsPrivate = $false
        }
    }
    $firstLogPath = $script:DiagnosticLogPath
    Close-Phase12DiagnosticLog
    Initialize-Phase12DiagnosticLog -BaseDirectory $testDirectory
    $secondLogPath = $script:DiagnosticLogPath
    $logCount = @(Get-ChildItem -LiteralPath $testDirectory -Recurse -Filter 'phase12-startup-*.log').Count
    Close-Phase12DiagnosticLog
    [pscustomobject]@{
        Created = (Test-Path -LiteralPath $testDirectory)
        UniqueLogCount = $logCount
        UniquePerRun = ($firstLogPath -cne $secondLogPath)
        FilePrivate = $fileIsPrivate
        Incremental = $hasIncrementalLines
        ContainsRawValues = $containsRawValues
    } | ConvertTo-Json -Compress
} finally {
    if ($null -ne $script:DiagnosticLogWriter) { Close-Phase12DiagnosticLog }
    if (Test-Path -LiteralPath $testDirectory) { Remove-Item -LiteralPath $testDirectory -Recurse -Force }
}
`);
  assert.match(output, /Flyway migration V12__direct_messaging\.sql failed; SQLSTATE 23505/);
  assert.match(output, /password=\[REDACTED\] URL=\[REDACTED\]/);
  assert.match(output, /diagnostic content withheld/);
  const outputLines = output.trim().split(/\r?\n/);
  const result = JSON.parse(outputLines[outputLines.length - 1]);
  assert.equal(result.Created, true);
  assert.equal(result.UniqueLogCount, 2);
  assert.equal(result.UniquePerRun, true);
  assert.equal(result.FilePrivate, true);
  assert.equal(result.Incremental, true);
  assert.equal(result.ContainsRawValues, false);
});

test('diagnostic storage defaults outside the repository and restricts directory access', () => {
  assert.match(diagnosticLog, /Join-Path \$env:LOCALAPPDATA 'Vistara\\Phase12\\diagnostics'/);
  assert.match(diagnosticLog, /StartsWith\(\$repositoryRoot/);
  assert.match(diagnosticLog, /runAcl\.SetAccessRuleProtection\(\$true, \$false\)/);
  assert.match(diagnosticLog, /CreateDirectory\(\$runDirectory, \$runAcl\)/);
  assert.match(diagnosticLog, /GetOwner\(\[System\.Security\.Principal\.SecurityIdentifier\]\)\.Equals\(\$identity\.User\)/);
  assert.match(diagnosticLog, /allowedWriteSids = @\(\$identity\.User\.Value/);
  assert.match(diagnosticLog, /The per-run diagnostic directory grants access to another principal/);
});

test('-Start reaches startup only after the complete preflight and target verifier', () => {
  const preflightIndex = main.indexOf('Invoke-Phase12Preflight');
  const successIndex = main.indexOf('$script:PreflightPassed = $true');
  const guardedOperationIndex = main.indexOf('if ($script:PreflightPassed -and ($Start -or $RunPostgresIntegrationTests))');
  assert.ok(preflightIndex >= 0 && preflightIndex < successIndex);
  assert.ok(successIndex < guardedOperationIndex);
  assert.ok(operations.indexOf("'-Dspring-boot.run.arguments=--verify-phase12-target'") < operations.indexOf('} elseif ($Start)'));
  assert.match(operations, /elseif \(\$Start\)\s*\{\s*& \.\\mvnw\.cmd 'spring-boot:run'/);
});

test('a failed preflight cannot reach the operation call', () => {
  const catchStart = main.indexOf('} catch {');
  const finallyStart = main.indexOf('} finally {', catchStart);
  const catchBlock = main.slice(catchStart, finallyStart);
  assert.ok(catchStart > main.indexOf('Invoke-Phase12Preflight'));
  assert.doesNotMatch(catchBlock, /Invoke-Phase12Operations|mvnw\.cmd|spring-boot:run/);
});

test('project references use masked input and are format-checked without being reported', () => {
  const readReference = functionSource('Read-MaskedProjectReference');
  assert.match(readReference, /Read-Host -Prompt \$Prompt -AsSecureString/);
  assert.match(readReference, /-cnotmatch '\^\[a-z0-9\]\{20\}\$'/);
  assert.match(readReference, /Masked project-reference input could not be captured/);
  assert.match(readReference, /No masked project-reference input was captured/);
  assert.match(preflight, /GetEnvironmentVariable\('SUPABASE_URL', 'Process'\)\) 'SUPABASE_URL'/);
  assert.match(preflight, /\$configuredSupabaseUri\.Host -cmatch '\^\(\[a-z0-9\]\{20\}\)\\\.supabase\\\.co\$'/);
  assert.match(preflight, /Confirm-Phase12ProjectSeparation/);
  assert.match(projectSeparation, /if \(\$script:ProjectReferencesVerified\)\s*\{\s*return\s*\}/);
  assert.equal((projectSeparation.match(/Read-MaskedProjectReference/g) || []).length, 1);
  assert.match(projectSeparation, /StringComparison\]::Ordinal/);
  assert.match(main, /Write-Output 'Phase 12 test preflight: PASS'/);
  assert.match(main, /Write-Output \('Phase 12 test preflight: FAIL - '/);
  assert.doesNotMatch(launcher, /Write-(?:Host|Output)[^\r\n]*\$(?:script:)?(?:TestProjectRef|ProductionProjectRef|reference)\b/i);
});

test('launcher accepts embedded credentials only when they match the isolated datasource', {
  skip: process.platform !== 'win32',
}, () => {
  const output = runPowerShell(`
$testRef = 'abcdefghijklmnopqrst'
$username = 'postgres.' + $testRef
$password = 'phase12 dummy+password&with=reserved'
$encodedPassword = [Uri]::EscapeDataString($password)
$url = 'jdbc:postgresql://aws-1-test-region.pooler.supabase.com:5432/postgres?user=' +
    $username + '&password=' + $encodedPassword + '&sslmode=require'
Assert-Phase12DatasourceUrl $url $username $password $testRef
'VALIDATION=PASS'
`, datasourceValidation);

  assert.match(output, /VALIDATION=PASS/);
  assert.doesNotMatch(output, /phase12 dummy|password=|abcdefghijklmnopqrst|jdbc:postgresql/);
});

test('launcher rejects credential mismatches and ambiguous datasource parameters without leaking values', {
  skip: process.platform !== 'win32',
}, () => {
  const output = runPowerShell(`
$testRef = 'abcdefghijklmnopqrst'
$otherRef = 'zyxwvutsrqponmlkjihg'
$username = 'postgres.' + $testRef
$otherUsername = 'postgres.' + $otherRef
$password = 'phase12-dummy-password'
$otherPassword = 'other-dummy-password'
$encodedPassword = [Uri]::EscapeDataString($password)
$base = 'jdbc:postgresql://aws-1-test-region.pooler.supabase.com:5432/postgres?'
$cases = New-Object 'System.Collections.Generic.List[string]'
[void]$cases.Add($base + 'user=' + $otherUsername + '&password=' + $encodedPassword + '&sslmode=require')
[void]$cases.Add($base + 'user=' + $username + '&password=' + [Uri]::EscapeDataString($otherPassword) + '&sslmode=require')
[void]$cases.Add($base + 'user=' + $username + '&sslmode=require')
[void]$cases.Add($base + 'user=' + $username + '&password=' + $encodedPassword + '&sslmode=disable')
[void]$cases.Add($base + 'user=' + $username + '&password=' + $encodedPassword + '&sslmode=require&applicationName=test')
[void]$cases.Add($base + 'user=' + $username + '&password=' + $encodedPassword + '&password=' + $encodedPassword + '&sslmode=require')
$rejected = 0
$noLeaks = $true
foreach ($url in $cases) {
    try {
        Assert-Phase12DatasourceUrl $url $username $password $testRef
    } catch {
        $rejected++
        foreach ($sensitiveValue in @($url, $username, $otherUsername, $password, $otherPassword, $testRef, $otherRef)) {
            if ($_.Exception.Message.Contains($sensitiveValue)) { $noLeaks = $false }
        }
    }
}
[pscustomobject]@{ Rejected = $rejected; NoLeaks = $noLeaks } | ConvertTo-Json -Compress
`, datasourceValidation);

  const result = JSON.parse(output.trim());
  assert.equal(result.Rejected, 6);
  assert.equal(result.NoLeaks, true);
  assert.doesNotMatch(output, /phase12-dummy-password|other-dummy-password|abcdefghijklmnopqrst|jdbc:postgresql/);
});

test('preflight profile checks match the configured datasource, Supabase, Flyway, and bootstrap wiring', () => {
  const patternBlock = profileChecks.match(/\$requiredProfilePatterns = @\(([\s\S]*?)\r?\n    \)/);
  assert.ok(patternBlock, 'missing profile configuration checks');
  const patterns = [...patternBlock[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  const profile = readFileSync(new URL('../backend/src/main/resources/application-phase12-test.yml', import.meta.url), 'utf8');
  const base = readFileSync(new URL('../backend/src/main/resources/application.yml', import.meta.url), 'utf8');

  assert.ok(patterns.length > 0);
  for (const pattern of patterns) {
    const javascriptPattern = pattern.replace(/^\(\?m\)/, '');
    assert.match(profile, new RegExp(javascriptPattern, 'm'));
  }

  const hikariSection = base.match(/^    hikari:[ \t]*\r?\n((?:^[ \t]{6,}[^\r\n]*(?:\r?\n|$))*)/m);
  const flywaySection = profile.match(/^  flyway:[ \t]*\r?\n((?:^[ \t]{4,}[^\r\n]*(?:\r?\n|$))*)/m);
  assert.ok(hikariSection, 'missing Hikari configuration');
  assert.ok(flywaySection, 'missing Flyway configuration');
  assert.deepEqual(
    [...hikariSection[1].matchAll(/^[ \t]{6}([A-Za-z0-9_-]+)\s*:/gm)].map((match) => match[1]).sort(),
    [
      'connection-test-query',
      'connection-timeout',
      'idle-timeout',
      'keepalive-time',
      'leak-detection-threshold',
      'max-lifetime',
      'maximum-pool-size',
      'minimum-idle',
      'pool-name',
    ].sort(),
  );
  assert.deepEqual(
    [...flywaySection[1].matchAll(/^[ \t]{4}([A-Za-z0-9_-]+)\s*:/gm)].map((match) => match[1]).sort(),
    ['baseline-on-migrate', 'enabled', 'locations', 'validate-on-migrate'].sort(),
  );
  assert.match(preflight, /Assert-Phase12DatasourceUrl/);
});

test('PostgreSQL integration tests stay disabled unless explicitly selected', () => {
  assert.match(preflight, /\$env:VISTARA_PHASE12_POSTGRES_TESTS = 'false'/);
  assert.match(operations, /if \(\$RunPostgresIntegrationTests\)\s*\{\s*\$env:VISTARA_PHASE12_POSTGRES_TESTS = 'true'/);
  assert.match(operations, /\} elseif \(\$Start\)/);
});

test('admin bootstrap remains disabled and file-supplied bootstrap details are cleared', () => {
  assert.match(preflight, /\$env:VISTARA_ADMIN_BOOTSTRAP_ENABLED = 'false'/);
  assert.match(preflight, /\$env:VISTARA_ADMIN_BOOTSTRAP_EMAIL = \$null/);
  assert.match(preflight, /\$env:VISTARA_ADMIN_BOOTSTRAP_PASSWORD = \$null/);
  assert.match(preflight, /\$env:VISTARA_ADMIN_BOOTSTRAP_FULL_NAME = \$null/);
});
