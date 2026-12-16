package com.vistara.config;

import com.zaxxer.hikari.HikariDataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.configuration.Configuration;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.EnumerablePropertySource;
import org.springframework.core.env.Environment;
import org.springframework.core.env.PropertySource;

import javax.sql.DataSource;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class Phase12TestTargetValidator {

    public static final String PROFILE = "phase12-test";

    private static final Pattern PROJECT_REFERENCE = Pattern.compile("[a-z0-9]{20}");
    private static final Pattern SESSION_POOLER_HOST =
            Pattern.compile("aws-[0-9]+-[a-z0-9-]+\\.pooler\\.supabase\\.com");
    private static final Pattern DATABASE_USERNAME =
            Pattern.compile("postgres\\.([a-z0-9]{20})");
    private static final Set<String> ALLOWED_DATASOURCE_QUERY_PARAMETERS =
            Set.of("sslmode", "user", "password");
    private static final List<String> ALTERNATE_DATASOURCE_PROPERTIES = List.of(
            "spring.flyway.url",
            "spring.flyway.user",
            "spring.flyway.password",
            "spring.flyway.driver-class-name",
            "spring.flyway.schemas",
            "spring.flyway.default-schema",
            "spring.flyway.target",
            "spring.flyway.init-sqls",
            "spring.datasource.hikari.jdbc-url",
            "spring.datasource.hikari.driver-class-name",
            "spring.datasource.hikari.data-source-jndi",
            "spring.datasource.hikari.data-source-jndi-name",
            "spring.datasource.hikari.data-source-class-name",
            "spring.datasource.hikari.data-source-properties",
            "spring.datasource.jndi-name",
            "spring.datasource.type"
    );
    private static final List<String> TEST_CONFIGURATION_PROPERTIES = List.of(
            "vistara.phase12-test.confirmation",
            "vistara.phase12-test.project-ref",
            "vistara.phase12-test.production-project-ref",
            "VISTARA_TEST_ENVIRONMENT_CONFIRMED",
            "VISTARA_TEST_SUPABASE_PROJECT_REF",
            "VISTARA_PRODUCTION_SUPABASE_PROJECT_REF"
    );
    private static final List<String> SYSTEM_PROPERTY_OVERRIDES = List.of(
            "spring.profiles.active",
            "spring.datasource.url",
            "spring.datasource.username",
            "spring.datasource.password",
            "spring.datasource.driver-class-name",
            "spring.datasource.hikari.jdbc-url",
            "spring.datasource.hikari.driver-class-name",
            "spring.datasource.hikari.data-source-jndi",
            "spring.datasource.hikari.data-source-jndi-name",
            "spring.datasource.hikari.data-source-class-name",
            "spring.datasource.hikari.data-source-properties",
            "spring.datasource.jndi-name",
            "spring.datasource.type",
            "spring.flyway.url",
            "spring.flyway.user",
            "spring.flyway.password",
            "spring.flyway.locations",
            "spring.flyway.enabled",
            "spring.flyway.baseline-on-migrate",
            "spring.flyway.validate-on-migrate",
            "vistara.supabase.url",
            "vistara.supabase.service-role-key",
            "vistara.security.jwt.issuer-uri",
            "vistara.security.jwt.jwks-uri",
            "vistara.security.jwt.audience",
            "vistara.phase12-test.confirmation",
            "vistara.phase12-test.project-ref",
            "vistara.phase12-test.production-project-ref",
            "vistara.admin.bootstrap.enabled"
    );

    private Phase12TestTargetValidator() {
    }

    public static void validateProcessEnvironment(Map<String, String> environment) {
        validateProcessEnvironment(environment, Map.of());
    }

    public static void validateProcessEnvironment(
            Map<String, String> environment,
            Map<?, ?> systemProperties
    ) {
        rejectAlternateDatasourceEnvironmentNames(environment.keySet());
        rejectAlternateDatasourceEnvironmentNames(systemProperties.keySet().stream()
                .map(String::valueOf)
                .toList());
        for (String property : SYSTEM_PROPERTY_OVERRIDES) {
            if (systemProperties.containsKey(property)) {
                fail("Spring target settings cannot be supplied as JVM system-property overrides");
            }
        }
        validate(splitProfiles(environment.get("SPRING_PROFILES_ACTIVE")), propertiesFromEnvironment(environment));
    }

    static void validateIfRequired(Environment environment) {
        String[] activeProfiles = environment.getActiveProfiles();
        boolean testProfileActive = Arrays.stream(activeProfiles).anyMatch(PROFILE::equals);
        boolean testConfigurationDetected = testProfileActive
                || containsAnyProperty(environment, TEST_CONFIGURATION_PROPERTIES)
                || "true".equalsIgnoreCase(environment.getProperty("VISTARA_PHASE12_POSTGRES_TESTS"))
                || containsPhase12ConfigImport(environment);

        if (testConfigurationDetected) {
            if (activeProfiles.length != 1 || !PROFILE.equals(activeProfiles[0].trim())) {
                fail("Phase 12 test configuration requires phase12-test to be the only active profile");
            }
            validateEnvironment(environment);
            return;
        }

        boolean devProfileActive = Arrays.stream(activeProfiles).anyMatch("dev"::equals);
        if (devProfileActive) {
            rejectAlternateDatasourceEnvironmentProperties(environment);
        }
        if (devProfileActive
                && !isLoopbackDatasource(environment.getProperty("spring.datasource.url"))
                && !"true".equalsIgnoreCase(environment.getProperty("vistara.dev.remote-database-confirmed"))) {
            fail("remote datasource under dev requires explicit VISTARA_DEV_REMOTE_DATABASE_CONFIRMED=true");
        }
    }

    static void validateEnvironment(Environment environment) {
        Map<String, String> properties = new HashMap<>();
        addResolved(properties, environment, "spring.datasource.url");
        addResolved(properties, environment, "spring.datasource.username");
        addResolved(properties, environment, "spring.datasource.password");
        addResolved(properties, environment, "spring.datasource.driver-class-name");
        addResolved(properties, environment, "vistara.supabase.url");
        addResolved(properties, environment, "vistara.supabase.service-role-key");
        addResolved(properties, environment, "vistara.security.jwt.issuer-uri");
        addResolved(properties, environment, "vistara.security.jwt.jwks-uri");
        addResolved(properties, environment, "vistara.security.jwt.audience");
        addResolved(properties, environment, "vistara.phase12-test.confirmation");
        addResolved(properties, environment, "vistara.phase12-test.project-ref");
        addResolved(properties, environment, "vistara.phase12-test.production-project-ref");
        addResolved(properties, environment, "vistara.admin.bootstrap.enabled");
        addResolved(properties, environment, "spring.flyway.enabled");
        addResolved(properties, environment, "spring.flyway.locations");
        addResolved(properties, environment, "spring.flyway.baseline-on-migrate");
        addResolved(properties, environment, "spring.flyway.validate-on-migrate");
        rejectAlternateDatasourceEnvironmentProperties(environment);
        for (String property : ALTERNATE_DATASOURCE_PROPERTIES) {
            if (environment.containsProperty(property)) {
                properties.put(property, environment.getProperty(property));
            }
        }
        validate(environment.getActiveProfiles(), properties);
    }

    static void validate(String[] activeProfiles, Map<String, String> properties) {
        if (activeProfiles.length != 1 || !PROFILE.equals(activeProfiles[0].trim())) {
            fail("the only active profile must be phase12-test");
        }
        rejectAlternateDatasourceProperties(properties);

        if (!"true".equalsIgnoreCase(required(properties, "vistara.phase12-test.confirmation"))) {
            fail("explicit test-environment confirmation is required");
        }

        String testProjectRef = required(properties, "vistara.phase12-test.project-ref");
        String productionProjectRef = required(properties, "vistara.phase12-test.production-project-ref");
        if (!PROJECT_REFERENCE.matcher(testProjectRef).matches()
                || !PROJECT_REFERENCE.matcher(productionProjectRef).matches()) {
            fail("test and production project references must be valid Supabase references");
        }
        if (testProjectRef.equals(productionProjectRef)) {
            fail("the approved test project must differ from the production project");
        }

        validateDatasource(
                required(properties, "spring.datasource.url"),
                required(properties, "spring.datasource.username"),
                required(properties, "spring.datasource.password"),
                testProjectRef
        );
        if (!"org.postgresql.Driver".equals(required(properties, "spring.datasource.driver-class-name"))) {
            fail("phase12-test requires the PostgreSQL JDBC driver");
        }
        required(properties, "vistara.supabase.service-role-key");
        required(properties, "vistara.security.jwt.audience");
        if (!"false".equalsIgnoreCase(required(properties, "vistara.admin.bootstrap.enabled"))) {
            fail("admin bootstrap must be disabled in phase12-test");
        }
        if (!"true".equalsIgnoreCase(required(properties, "spring.flyway.enabled"))
                || !"classpath:db/migration".equals(required(properties, "spring.flyway.locations"))
                || !"false".equalsIgnoreCase(required(properties, "spring.flyway.baseline-on-migrate"))
                || !"true".equalsIgnoreCase(required(properties, "spring.flyway.validate-on-migrate"))) {
            fail("phase12-test Flyway settings must retain the explicit migration configuration");
        }

        validateSupabaseEndpoints(
                required(properties, "vistara.supabase.url"),
                required(properties, "vistara.security.jwt.issuer-uri"),
                required(properties, "vistara.security.jwt.jwks-uri"),
                testProjectRef
        );
    }

    static void validateBeforeMigration(
            Environment environment,
            DataSource applicationDataSource,
            Flyway flyway
    ) {
        validateEnvironment(environment);
        String testProjectRef = environment.getProperty("vistara.phase12-test.project-ref");
        validateEffectiveDataSource(applicationDataSource, environment, testProjectRef);

        Configuration flywayConfiguration = flyway.getConfiguration();
        if (flywayConfiguration == null
                || flywayConfiguration.getDataSource() != applicationDataSource) {
            fail("Flyway must use the already-validated application datasource");
        }
    }

    private static void validateEffectiveDataSource(
            DataSource dataSource,
            Environment environment,
            String testProjectRef
    ) {
        if (!(dataSource instanceof HikariDataSource)) {
            fail("phase12-test requires the validated Hikari datasource");
        }
        HikariDataSource hikariDataSource = (HikariDataSource) dataSource;

        if (hikariDataSource.getDataSource() != null
                || hikariDataSource.getDataSourceClassName() != null
                || hikariDataSource.getDataSourceJNDI() != null) {
            fail("custom Hikari datasource routes are not allowed in phase12-test");
        }
        if (!"org.postgresql.Driver".equals(hikariDataSource.getDriverClassName())) {
            fail("phase12-test requires the PostgreSQL JDBC driver");
        }
        String effectiveUrl = hikariDataSource.getJdbcUrl();
        String effectiveUsername = hikariDataSource.getUsername();
        String effectivePassword = hikariDataSource.getPassword();
        String configuredUrl = environment.getProperty("spring.datasource.url");
        String configuredUsername = environment.getProperty("spring.datasource.username");
        String configuredPassword = environment.getProperty("spring.datasource.password");
        if (!same(effectiveUrl, configuredUrl)
                || !same(effectiveUsername, configuredUsername)
                || !same(effectivePassword, configuredPassword)) {
            fail("effective datasource settings changed after initial validation");
        }
        validateDatasource(effectiveUrl, effectiveUsername, effectivePassword, testProjectRef);
    }

    private static Map<String, String> propertiesFromEnvironment(Map<String, String> environment) {
        Map<String, String> properties = new HashMap<>();
        properties.put("spring.datasource.url", environment.get("SPRING_DATASOURCE_URL"));
        properties.put("spring.datasource.username", environment.get("SPRING_DATASOURCE_USERNAME"));
        properties.put("spring.datasource.password", environment.get("SPRING_DATASOURCE_PASSWORD"));
        properties.put(
                "spring.datasource.driver-class-name",
                environment.getOrDefault("SPRING_DATASOURCE_DRIVER_CLASS_NAME", "org.postgresql.Driver")
        );
        properties.put("vistara.supabase.url", environment.get("SUPABASE_URL"));
        properties.put("vistara.supabase.service-role-key", environment.get("SUPABASE_SERVICE_ROLE_KEY"));
        properties.put("vistara.security.jwt.issuer-uri", environment.get("SUPABASE_JWT_ISSUER_URI"));
        properties.put("vistara.security.jwt.jwks-uri", environment.get("SUPABASE_JWKS_URI"));
        properties.put("vistara.security.jwt.audience", environment.get("SUPABASE_JWT_AUDIENCE"));
        properties.put("vistara.phase12-test.confirmation", environment.get("VISTARA_TEST_ENVIRONMENT_CONFIRMED"));
        properties.put("vistara.phase12-test.project-ref", environment.get("VISTARA_TEST_SUPABASE_PROJECT_REF"));
        properties.put(
                "vistara.phase12-test.production-project-ref",
                environment.get("VISTARA_PRODUCTION_SUPABASE_PROJECT_REF")
        );
        properties.put(
                "vistara.admin.bootstrap.enabled",
                environment.getOrDefault("VISTARA_ADMIN_BOOTSTRAP_ENABLED", "false")
        );
        properties.put("spring.flyway.enabled", environment.getOrDefault("SPRING_FLYWAY_ENABLED", "true"));
        properties.put(
                "spring.flyway.locations",
                environment.getOrDefault("SPRING_FLYWAY_LOCATIONS", "classpath:db/migration")
        );
        properties.put(
                "spring.flyway.baseline-on-migrate",
                environment.getOrDefault("SPRING_FLYWAY_BASELINE_ON_MIGRATE", "false")
        );
        properties.put(
                "spring.flyway.validate-on-migrate",
                environment.getOrDefault("SPRING_FLYWAY_VALIDATE_ON_MIGRATE", "true")
        );
        for (String property : ALTERNATE_DATASOURCE_PROPERTIES) {
            String environmentName = toEnvironmentName(property);
            if (environment.containsKey(environmentName)) {
                properties.put(property, environment.get(environmentName));
            }
        }
        return properties;
    }

    private static String toEnvironmentName(String property) {
        return property.replace('.', '_').replace('-', '_').toUpperCase(Locale.ROOT);
    }

    private static String[] splitProfiles(String activeProfiles) {
        if (activeProfiles == null || activeProfiles.isBlank()) {
            return new String[0];
        }
        return Arrays.stream(activeProfiles.split(","))
                .map(String::trim)
                .toArray(String[]::new);
    }

    private static boolean containsAnyProperty(Environment environment, List<String> properties) {
        return properties.stream().anyMatch(environment::containsProperty);
    }

    private static boolean containsPhase12ConfigImport(Environment environment) {
        String configName = environment.getProperty("spring.config.name", "");
        String configImport = environment.getProperty("spring.config.import", "");
        return configName.toLowerCase(Locale.ROOT).contains("phase12-test")
                || configImport.toLowerCase(Locale.ROOT).contains("phase12-test");
    }

    private static void addResolved(
            Map<String, String> properties,
            Environment environment,
            String propertyName
    ) {
        try {
            properties.put(propertyName, environment.getProperty(propertyName));
        } catch (IllegalArgumentException exception) {
            properties.put(propertyName, null);
        }
    }

    private static void rejectAlternateDatasourceProperties(Map<String, String> properties) {
        if (properties.keySet().stream().anyMatch(Phase12TestTargetValidator::isAlternateDatasourceProperty)) {
            fail("separate or alternate datasource configuration is not allowed");
        }
    }

    private static void rejectAlternateDatasourceEnvironmentProperties(Environment environment) {
        if (!(environment instanceof ConfigurableEnvironment configurableEnvironment)) {
            return;
        }
        for (PropertySource<?> propertySource : configurableEnvironment.getPropertySources()) {
            if (propertySource instanceof EnumerablePropertySource<?> enumerablePropertySource) {
                rejectAlternateDatasourceEnvironmentNames(List.of(enumerablePropertySource.getPropertyNames()));
            }
        }
    }

    private static void rejectAlternateDatasourceEnvironmentNames(Iterable<String> propertyNames) {
        for (String propertyName : propertyNames) {
            if (isAlternateDatasourceProperty(propertyName)) {
                fail("separate or alternate datasource configuration is not allowed");
            }
        }
    }

    private static boolean isAlternateDatasourceProperty(String propertyName) {
        String normalized = normalizePropertyName(propertyName);
        for (String alternateProperty : ALTERNATE_DATASOURCE_PROPERTIES) {
            String alternateNormalized = normalizePropertyName(alternateProperty);
            if (normalized.equals(alternateNormalized)
                    || (alternateProperty.equals("spring.datasource.hikari.data-source-properties")
                    && normalized.startsWith(alternateNormalized))) {
                return true;
            }
        }
        return false;
    }

    private static String normalizePropertyName(String propertyName) {
        return propertyName.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
    }

    private static String required(Map<String, String> properties, String name) {
        String value = properties.get(name);
        if (value == null || value.isBlank()) {
            fail("required test configuration is missing");
        }
        return value.trim();
    }

    private static void validateDatasource(
            String jdbcUrl,
            String username,
            String password,
            String testProjectRef
    ) {
        if (password == null || password.isBlank()) {
            fail("required test configuration is missing");
        }
        if (!jdbcUrl.startsWith("jdbc:postgresql://")) {
            fail("datasource URL is not a PostgreSQL session-pooler URL");
        }

        URI target;
        try {
            target = URI.create(jdbcUrl.substring("jdbc:".length()));
        } catch (IllegalArgumentException exception) {
            fail("datasource URL is malformed");
            return;
        }

        String host = target.getHost() == null ? "" : target.getHost().toLowerCase(Locale.ROOT);
        if (!"postgresql".equalsIgnoreCase(target.getScheme())
                || !SESSION_POOLER_HOST.matcher(host).matches()
                || target.getPort() != 5432
                || target.getRawUserInfo() != null
                || target.getRawFragment() != null
                || !"/postgres".equals(target.getRawPath())) {
            fail("datasource target is not the approved Supabase session-pooler database");
        }

        Matcher usernameMatcher = DATABASE_USERNAME.matcher(username);
        if (!usernameMatcher.matches() || !testProjectRef.equals(usernameMatcher.group(1))) {
            fail("datasource project reference does not match the approved test project");
        }

        Map<String, String> queryParameters = parseDatasourceQuery(target.getRawQuery());
        if (!"require".equals(queryParameters.get("sslmode"))) {
            fail("datasource target must require TLS");
        }

        boolean hasEmbeddedUsername = queryParameters.containsKey("user");
        boolean hasEmbeddedPassword = queryParameters.containsKey("password");
        if (hasEmbeddedUsername != hasEmbeddedPassword) {
            fail("embedded datasource username and password must be provided together");
        }
        if (hasEmbeddedUsername
                && (!username.equals(queryParameters.get("user"))
                || !sameSecret(password, queryParameters.get("password")))) {
            fail("embedded datasource credentials must match the validated datasource credentials");
        }
    }

    private static Map<String, String> parseDatasourceQuery(String rawQuery) {
        if (rawQuery == null || rawQuery.isBlank()) {
            fail("datasource URL query parameters are required");
        }

        Map<String, String> parameters = new HashMap<>();
        for (String component : rawQuery.split("&", -1)) {
            int separator = component.indexOf('=');
            if (separator <= 0) {
                fail("datasource URL query parameters are malformed");
            }

            String name = component.substring(0, separator);
            String encodedValue = component.substring(separator + 1);
            if (!ALLOWED_DATASOURCE_QUERY_PARAMETERS.contains(name)
                    || parameters.containsKey(name)
                    || encodedValue.isEmpty()) {
                fail("datasource URL query parameters are not approved");
            }

            try {
                parameters.put(name, URLDecoder.decode(encodedValue, StandardCharsets.UTF_8));
            } catch (IllegalArgumentException exception) {
                fail("datasource URL query parameters are malformed");
            }
        }
        return parameters;
    }

    private static boolean sameSecret(String expected, String actual) {
        return expected != null
                && actual != null
                && MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                actual.getBytes(StandardCharsets.UTF_8)
        );
    }

    private static void validateSupabaseEndpoints(
            String supabaseUrl,
            String issuerUri,
            String jwksUri,
            String testProjectRef
    ) {
        URI supabase = parseHttpsUri(supabaseUrl);
        URI issuer = parseHttpsUri(issuerUri);
        URI jwks = parseHttpsUri(jwksUri);
        String expectedHost = testProjectRef + ".supabase.co";

        if (!expectedHost.equalsIgnoreCase(supabase.getHost())
                || !(supabase.getRawPath().isEmpty() || "/".equals(supabase.getRawPath()))
                || !expectedHost.equalsIgnoreCase(issuer.getHost())
                || !"/auth/v1".equals(issuer.getRawPath())
                || !expectedHost.equalsIgnoreCase(jwks.getHost())
                || !"/auth/v1/.well-known/jwks.json".equals(jwks.getRawPath())) {
            fail("Supabase URL, issuer, and JWKS endpoint must belong to the approved test project");
        }
    }

    private static URI parseHttpsUri(String value) {
        URI uri;
        try {
            uri = URI.create(value);
        } catch (IllegalArgumentException exception) {
            fail("Supabase endpoint is malformed");
            return null;
        }

        if (!"https".equalsIgnoreCase(uri.getScheme())
                || uri.getHost() == null
                || (uri.getPort() != -1 && uri.getPort() != 443)
                || uri.getRawUserInfo() != null
                || uri.getRawQuery() != null
                || uri.getRawFragment() != null) {
            fail("Supabase endpoint is malformed");
        }
        return uri;
    }

    private static boolean isLoopbackDatasource(String jdbcUrl) {
        if (jdbcUrl == null || !jdbcUrl.startsWith("jdbc:postgresql://")) {
            return false;
        }
        try {
            String host = URI.create(jdbcUrl.substring("jdbc:".length())).getHost();
            return host != null && List.of("localhost", "127.0.0.1", "::1", "[::1]")
                    .contains(host.toLowerCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }

    private static boolean same(String left, String right) {
        return left != null && left.equals(right);
    }

    private static void fail(String reason) {
        throw new IllegalStateException("Phase 12 test isolation validation failed: " + reason + ".");
    }
}
