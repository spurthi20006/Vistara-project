package com.vistara.config;

import com.vistara.admin.AdminBootstrapRunner;
import com.zaxxer.hikari.HikariDataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.configuration.Configuration;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.flyway.FlywayAutoConfiguration;
import org.springframework.boot.autoconfigure.flyway.FlywayMigrationInitializer;
import org.springframework.boot.autoconfigure.flyway.FlywayMigrationStrategy;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.ApplicationContextInitializer;
import org.springframework.context.annotation.Profile;
import org.springframework.context.support.GenericApplicationContext;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.env.Environment;
import org.springframework.mock.env.MockEnvironment;

import java.io.IOException;
import java.io.InputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.sql.DataSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class Phase12TestTargetValidatorTest {

    private static final String TEST_PROJECT_REF = "abcdefghijklmnopqrst";
    private static final String PRODUCTION_PROJECT_REF = "qrstuvwxyzabcdefghij";
    private static final AtomicBoolean BOOT_MIGRATION_STRATEGY_INVOKED = new AtomicBoolean();

    @Test
    void acceptsAnExplicitSessionPoolerTargetForTheApprovedTestProject() {
        assertThatCode(() -> Phase12TestTargetValidator.validate(
                new String[]{Phase12TestTargetValidator.PROFILE},
                validConfiguration()
        )).doesNotThrowAnyException();
    }

    @Test
    void acceptsMatchingEmbeddedDatasourceCredentials() {
        Map<String, String> configuration = configurationWithEmbeddedCredentials(
                "phase12 test+password/with?reserved&characters="
        );

        assertThatCode(() -> validate(configuration)).doesNotThrowAnyException();
    }

    @Test
    void acceptsEmbeddedDatasourceCredentialsFromProcessEnvironmentVariables() {
        Map<String, String> configuration = configurationWithEmbeddedCredentials("process-env-dummy-password");
        Map<String, String> environment = validProcessEnvironment();
        environment.put("SPRING_DATASOURCE_URL", configuration.get("spring.datasource.url"));
        environment.put("SPRING_DATASOURCE_PASSWORD", configuration.get("spring.datasource.password"));

        assertThatCode(() -> Phase12TestTargetValidator.validateProcessEnvironment(environment))
                .doesNotThrowAnyException();
    }

    @Test
    void rejectsEmbeddedCredentialsForAnotherProject() {
        Map<String, String> configuration = validConfiguration();
        String embeddedUsername = "postgres." + PRODUCTION_PROJECT_REF;
        configuration.put(
                "spring.datasource.url",
                sessionPoolerUrl(embeddedUsername, configuration.get("spring.datasource.password"))
        );

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("embedded datasource credentials");
    }

    @Test
    void rejectsMismatchedEmbeddedPasswordWithoutLeakingCredentialValues() {
        Map<String, String> configuration = validConfiguration();
        String embeddedPassword = "embedded-only-dummy-password";
        String jdbcUrl = sessionPoolerUrl(
                configuration.get("spring.datasource.username"),
                embeddedPassword
        );
        configuration.put("spring.datasource.url", jdbcUrl);

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .satisfies(exception -> {
                    String message = exception.getMessage();
                    assertThat(message).contains("embedded datasource credentials");
                    assertThat(message).doesNotContain(embeddedPassword, jdbcUrl);
                });
    }

    @Test
    void rejectsPartialDuplicateAndUnapprovedDatasourceQueryParameters() {
        String username = "postgres." + TEST_PROJECT_REF;
        for (String jdbcUrl : List.of(
                "jdbc:postgresql://aws-0-test-region.pooler.supabase.com:5432/postgres"
                        + "?user=" + username + "&sslmode=require",
                "jdbc:postgresql://aws-0-test-region.pooler.supabase.com:5432/postgres"
                        + "?user=" + username + "&password=dummy&password=dummy&sslmode=require",
                "jdbc:postgresql://aws-0-test-region.pooler.supabase.com:5432/postgres"
                        + "?user=" + username + "&password=dummy&sslmode=require&applicationName=test"
        )) {
            Map<String, String> configuration = validConfiguration();
            configuration.put("spring.datasource.url", jdbcUrl);

            assertThatThrownBy(() -> validate(configuration))
                    .isInstanceOf(IllegalStateException.class);
        }
    }

    @Test
    void acceptsTheSameConfigurationFromProcessEnvironmentVariables() {
        assertThatCode(() -> Phase12TestTargetValidator.validateProcessEnvironment(validProcessEnvironment()))
                .doesNotThrowAnyException();
    }

    @Test
    void rejectsFlywayHikariAndJndiEnvironmentOverrides() {
        for (String property : List.of(
                "SPRING_FLYWAY_URL",
                "SPRING_FLYWAY_USER",
                "SPRING_FLYWAY_PASSWORD",
                "SPRING_DATASOURCE_HIKARI_JDBC_URL",
                "SPRING_DATASOURCE_HIKARI_DRIVER_CLASS_NAME",
                "SPRING_DATASOURCE_HIKARI_DATA_SOURCE_JNDI",
                "SPRING_DATASOURCE_HIKARI_DATA_SOURCE_JNDI_NAME",
                "SPRING_DATASOURCE_HIKARI_DATA_SOURCE_PROPERTIES_SSLMODE",
                "SPRING_DATASOURCE_JNDI_NAME"
        )) {
            Map<String, String> environment = validProcessEnvironment();
            environment.put(property, "override");

            assertThatThrownBy(() -> Phase12TestTargetValidator.validateProcessEnvironment(environment))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining("alternate datasource");
        }
    }

    @Test
    void rejectsHikariDriverAndJndiOverrides() {
        for (String property : List.of(
                "spring.datasource.hikari.driver-class-name",
                "spring.datasource.hikari.data-source-jndi",
                "spring.datasource.hikari.data-source-jndi-name"
        )) {
            Map<String, String> configuration = validConfiguration();
            configuration.put(property, "override");

            assertThatThrownBy(() -> validate(configuration))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining("alternate datasource");
        }
    }

    @Test
    void loadsTheTestProfileConfigurationWithFlywayExplicitlyEnabled() throws IOException {
        List<PropertySource<?>> sources = new YamlPropertySourceLoader().load(
                "phase12-test",
                new ClassPathResource("application-phase12-test.yml")
        );

        assertThat(sources).isNotEmpty();
        PropertySource<?> profile = sources.get(0);
        assertThat(profile.getProperty("spring.flyway.enabled")).isEqualTo(true);
        assertThat(profile.getProperty("spring.datasource.url")).isEqualTo("${SPRING_DATASOURCE_URL}");
        assertThat(profile.getProperty("spring.datasource.username"))
                .isEqualTo("${SPRING_DATASOURCE_USERNAME}");
        assertThat(profile.getProperty("spring.datasource.password"))
                .isEqualTo("${SPRING_DATASOURCE_PASSWORD}");
        assertThat(profile.getProperty("vistara.admin.bootstrap.enabled")).isEqualTo(false);
        assertThat(profile.getProperty("spring.flyway.url")).isNull();
        assertThat(profile.getProperty("spring.flyway.user")).isNull();
        assertThat(profile.getProperty("spring.flyway.password")).isNull();
    }

    @Test
    void rejectsMissingConfirmation() {
        Map<String, String> configuration = validConfiguration();
        configuration.put("vistara.phase12-test.confirmation", "false");

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("confirmation");
    }

    @Test
    void rejectsTheProductionProjectAsTheTestProject() {
        Map<String, String> configuration = validConfiguration();
        configuration.put("vistara.phase12-test.project-ref", PRODUCTION_PROJECT_REF);
        configuration.put(
                "vistara.supabase.url",
                "https://" + PRODUCTION_PROJECT_REF + ".supabase.co"
        );
        configuration.put(
                "vistara.security.jwt.issuer-uri",
                "https://" + PRODUCTION_PROJECT_REF + ".supabase.co/auth/v1"
        );
        configuration.put(
                "vistara.security.jwt.jwks-uri",
                "https://" + PRODUCTION_PROJECT_REF + ".supabase.co/auth/v1/.well-known/jwks.json"
        );
        configuration.put("spring.datasource.username", "postgres." + PRODUCTION_PROJECT_REF);

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("differ from the production project");
    }

    @Test
    void rejectsDatasourceCredentialsBoundToAnotherProject() {
        Map<String, String> configuration = validConfiguration();
        configuration.put("spring.datasource.username", "postgres." + PRODUCTION_PROJECT_REF);

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("datasource project reference");
    }

    @Test
    void rejectsAmbiguousOrNonApprovedDatasourceTargets() {
        Map<String, String> configuration = validConfiguration();
        configuration.put(
                "spring.datasource.url",
                "jdbc:postgresql://database.pooler.supabase.com:5432/other?sslmode=require"
        );

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("datasource target");
    }

    @Test
    void rejectsProfilesThatCombineTheTestProfileWithAnotherProfile() {
        assertThatThrownBy(() -> Phase12TestTargetValidator.validate(
                new String[]{Phase12TestTargetValidator.PROFILE, "prod"},
                validConfiguration()
        )).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("only active profile");
    }

    @Test
    void rejectsMissingDatasourceConfiguration() {
        Map<String, String> configuration = validConfiguration();
        configuration.remove("spring.datasource.url");

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("required test configuration");
    }

    @Test
    void rejectsMissingTestProjectReference() {
        Map<String, String> configuration = validConfiguration();
        configuration.remove("vistara.phase12-test.project-ref");

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("required test configuration");
    }

    @Test
    void rejectsMissingProductionProjectReference() {
        Map<String, String> configuration = validConfiguration();
        configuration.remove("vistara.phase12-test.production-project-ref");

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("required test configuration");
    }

    @Test
    void rejectsMalformedJdbcUrls() {
        Map<String, String> configuration = validConfiguration();
        configuration.put("spring.datasource.url", "jdbc:postgresql://bad%zz");

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("malformed");
    }

    @Test
    void rejectsEncodedAndAmbiguousJdbcUrls() {
        for (String jdbcUrl : List.of(
                validConfiguration().get("spring.datasource.url")
                        .replace("test-region", "test%2dregion"),
                validConfiguration().get("spring.datasource.url") + "&sslmode=disable"
        )) {
            Map<String, String> configuration = validConfiguration();
            configuration.put("spring.datasource.url", jdbcUrl);

            assertThatThrownBy(() -> validate(configuration))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining("datasource");
        }
    }

    @Test
    void rejectsSupabaseIssuerMismatch() {
        Map<String, String> configuration = validConfiguration();
        configuration.put(
                "vistara.security.jwt.issuer-uri",
                "https://" + PRODUCTION_PROJECT_REF + ".supabase.co/auth/v1"
        );

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("approved test project");
    }

    @Test
    void rejectsFlywayDatasourceOverrides() {
        for (String property : List.of(
                "spring.flyway.url",
                "spring.flyway.user",
                "spring.flyway.password"
        )) {
            Map<String, String> configuration = validConfiguration();
            configuration.put(property, "override");

            assertThatThrownBy(() -> validate(configuration))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining("alternate datasource");
        }
    }

    @Test
    void rejectsFlywayMigrationScopeOverrides() {
        Map<String, String> configuration = validConfiguration();
        configuration.put("spring.flyway.locations", "classpath:unapproved");

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("explicit migration configuration");
    }

    @Test
    void rejectsHikariJdbcUrlOverride() {
        Map<String, String> configuration = validConfiguration();
        configuration.put("spring.datasource.hikari.jdbc-url", "override");

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("alternate datasource");
    }

    @Test
    void rejectsJndiDatasourceOverride() {
        Map<String, String> configuration = validConfiguration();
        configuration.put("spring.datasource.jndi-name", "override");

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("alternate datasource");
    }

    @Test
    void rejectsCustomDatasourceDriver() {
        Map<String, String> configuration = validConfiguration();
        configuration.put("spring.datasource.driver-class-name", "custom.Driver");

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("PostgreSQL JDBC driver");
    }

    @Test
    void rejectsTestConfigurationWhenDevProfileIsActive() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("dev");
        environment.setProperty("VISTARA_TEST_ENVIRONMENT_CONFIRMED", "true");

        assertThatThrownBy(() -> Phase12TestTargetValidator.validateIfRequired(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("requires phase12-test");
    }

    @Test
    void phase12IntegrationGateCannotBeUsedWithDevProfile() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("dev");
        environment.setProperty("VISTARA_PHASE12_POSTGRES_TESTS", "true");

        assertThatThrownBy(() -> Phase12TestTargetValidator.validateIfRequired(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("requires phase12-test");
    }

    @Test
    void disabledIntegrationGateDoesNotChangeNormalLocalDevStartup() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("dev");
        environment.setProperty("spring.datasource.url", "jdbc:postgresql://localhost:5432/postgres");
        environment.setProperty("VISTARA_PHASE12_POSTGRES_TESTS", "false");

        assertThatCode(() -> Phase12TestTargetValidator.validateIfRequired(environment))
                .doesNotThrowAnyException();
    }

    @Test
    void rejectsTestConfigurationWhenProdProfileIsActive() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("prod");
        environment.setProperty("vistara.phase12-test.project-ref", TEST_PROJECT_REF);

        assertThatThrownBy(() -> Phase12TestTargetValidator.validateIfRequired(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("requires phase12-test");
    }

    @Test
    void ordinaryLocalDevDoesNotRequireTestCredentials() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("dev");
        environment.setProperty(
                "spring.datasource.url",
                "jdbc:postgresql://localhost:5432/vistara?sslmode=disable"
        );

        assertThatCode(() -> Phase12TestTargetValidator.validateIfRequired(environment))
                .doesNotThrowAnyException();
    }

    @Test
    void remoteDevDatasourceRequiresAnExplicitOptIn() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("dev");
        environment.setProperty("spring.datasource.url", validConfiguration().get("spring.datasource.url"));

        assertThatThrownBy(() -> Phase12TestTargetValidator.validateIfRequired(environment))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("remote datasource under dev");
    }

    @Test
    void rejectsAdminBootstrapOverride() {
        Map<String, String> configuration = validConfiguration();
        configuration.put("vistara.admin.bootstrap.enabled", "true");

        assertThatThrownBy(() -> validate(configuration))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("admin bootstrap");
    }

    @Test
    void adminBootstrapRunnerIsExcludedFromPhase12TestProfile() {
        Profile profile = AdminBootstrapRunner.class.getAnnotation(Profile.class);

        assertThat(profile).isNotNull();
        assertThat(profile.value()).containsExactly("!phase12-test");
    }

    @Test
    void laterInitializerOverrideIsRejectedBeforeFlywayMigration() {
        MockEnvironment environment = validTestEnvironment();
        Phase12TestTargetValidator.validateIfRequired(environment);
        GenericApplicationContext context = new GenericApplicationContext();
        context.setEnvironment(environment);
        ApplicationContextInitializer<GenericApplicationContext> laterInitializer =
                applicationContext -> applicationContext.getEnvironment().getPropertySources().addFirst(
                        new MapPropertySource("later-initializer", Map.of("spring.flyway.url", "override"))
                );
        laterInitializer.initialize(context);

        Flyway flyway = mockFlyway(validDataSource());
        Phase12TestFlywayMigrationStrategy strategy =
                new Phase12TestFlywayMigrationStrategy(environment, validDataSource());

        FlywayMigrationInitializer migrationInitializer = new FlywayMigrationInitializer(flyway, strategy);
        assertThatThrownBy(migrationInitializer::afterPropertiesSet)
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("alternate datasource");
        verify(flyway, never()).migrate();
    }

    @Test
    void flywayMigrationUsesOnlyTheValidatedApplicationDatasource() {
        HikariDataSource datasource = validDataSource();
        MockEnvironment environment = validTestEnvironment();
        Flyway flyway = mockFlyway(datasource);
        Phase12TestFlywayMigrationStrategy strategy =
                new Phase12TestFlywayMigrationStrategy(environment, datasource);

        FlywayMigrationInitializer migrationInitializer = new FlywayMigrationInitializer(flyway, strategy);
        assertThatCode(migrationInitializer::afterPropertiesSet).doesNotThrowAnyException();
        verify(flyway).migrate();
    }

    @Test
    void embeddedCredentialsAreValidatedBeforeFlywayUsesTheApplicationDatasource() {
        Map<String, String> configuration =
                configurationWithEmbeddedCredentials("flyway-dummy-password+with%reserved");
        HikariDataSource datasource = validDataSource(configuration);
        MockEnvironment environment = validTestEnvironment(configuration);
        Flyway flyway = mockFlyway(datasource);
        Phase12TestFlywayMigrationStrategy strategy =
                new Phase12TestFlywayMigrationStrategy(environment, datasource);

        FlywayMigrationInitializer migrationInitializer = new FlywayMigrationInitializer(flyway, strategy);
        assertThatCode(migrationInitializer::afterPropertiesSet).doesNotThrowAnyException();
        verify(flyway).migrate();
    }

    @Test
    void springBootFlywayAutoConfigurationUsesTheGuardedStrategy() {
        BOOT_MIGRATION_STRATEGY_INVOKED.set(false);
        String[] properties = validConfiguration().entrySet().stream()
                .map(entry -> entry.getKey() + "=" + entry.getValue())
                .toArray(String[]::new);

        new ApplicationContextRunner()
                .withConfiguration(AutoConfigurations.of(FlywayAutoConfiguration.class))
                .withUserConfiguration(FlywayAutoConfigurationTestConfiguration.class)
                .withInitializer(context ->
                        context.getEnvironment().setActiveProfiles(Phase12TestTargetValidator.PROFILE))
                .withPropertyValues(properties)
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    assertThat(context).hasSingleBean(FlywayMigrationInitializer.class);
                    assertThat(context).hasSingleBean(FlywayMigrationStrategy.class);
                    assertThat(context).hasSingleBean(Flyway.class);
                    assertThat(BOOT_MIGRATION_STRATEGY_INVOKED).isTrue();
                });
    }

    @Test
    void phase12ProfileConfigurationProvidesTheFinalValidationStrategy() {
        assertThat(Phase12TestFlywayConfiguration.class.getAnnotation(Profile.class).value())
                .containsExactly(Phase12TestTargetValidator.PROFILE);
        assertThat(new Phase12TestFlywayConfiguration().phase12TestFlywayMigrationStrategy(
                validTestEnvironment(),
                validDataSource()
        )).isInstanceOf(Phase12TestFlywayMigrationStrategy.class);
    }

    @Test
    void rejectsSeparateFlywayDatasourceBeforeMigration() {
        HikariDataSource applicationDatasource = validDataSource();
        Flyway flyway = mockFlyway(new HikariDataSource());
        Phase12TestFlywayMigrationStrategy strategy =
                new Phase12TestFlywayMigrationStrategy(validTestEnvironment(), applicationDatasource);

        FlywayMigrationInitializer migrationInitializer = new FlywayMigrationInitializer(flyway, strategy);
        assertThatThrownBy(migrationInitializer::afterPropertiesSet)
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("already-validated application datasource");
        verify(flyway, never()).migrate();
    }

    @Test
    void rejectsSpringTargetSystemPropertyOverridesDuringPreflight() {
        assertThatThrownBy(() -> Phase12TestTargetValidator.validateProcessEnvironment(
                Map.of(),
                Map.of("spring.flyway.url", "override")
        )).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("alternate datasource");
    }

    @Test
    void registersTheIsolationInitializerWithSpring() throws IOException {
        Properties factories = new Properties();
        try (InputStream input = getClass().getClassLoader().getResourceAsStream("META-INF/spring.factories")) {
            assertThat(input).isNotNull();
            factories.load(input);
        }

        assertThat(factories.getProperty("org.springframework.context.ApplicationContextInitializer"))
                .contains(Phase12TestIsolationInitializer.class.getName());
    }

    private static void validate(Map<String, String> configuration) {
        Phase12TestTargetValidator.validate(
                new String[]{Phase12TestTargetValidator.PROFILE},
                configuration
        );
    }

    private static Map<String, String> validConfiguration() {
        Map<String, String> configuration = new HashMap<>();
        configuration.put("spring.datasource.url",
                "jdbc:postgresql://aws-0-test-region.pooler.supabase.com:5432/postgres?sslmode=require");
        configuration.put("spring.datasource.username", "postgres." + TEST_PROJECT_REF);
        configuration.put("spring.datasource.password", "required-placeholder");
        configuration.put("spring.datasource.driver-class-name", "org.postgresql.Driver");
        configuration.put("vistara.supabase.url", "https://" + TEST_PROJECT_REF + ".supabase.co");
        configuration.put("vistara.supabase.service-role-key", "required-placeholder");
        configuration.put(
                "vistara.security.jwt.issuer-uri",
                "https://" + TEST_PROJECT_REF + ".supabase.co/auth/v1"
        );
        configuration.put(
                "vistara.security.jwt.jwks-uri",
                "https://" + TEST_PROJECT_REF + ".supabase.co/auth/v1/.well-known/jwks.json"
        );
        configuration.put("vistara.security.jwt.audience", "authenticated");
        configuration.put("vistara.phase12-test.confirmation", "true");
        configuration.put("vistara.phase12-test.project-ref", TEST_PROJECT_REF);
        configuration.put("vistara.phase12-test.production-project-ref", PRODUCTION_PROJECT_REF);
        configuration.put("vistara.admin.bootstrap.enabled", "false");
        configuration.put("spring.flyway.enabled", "true");
        configuration.put("spring.flyway.locations", "classpath:db/migration");
        configuration.put("spring.flyway.baseline-on-migrate", "false");
        configuration.put("spring.flyway.validate-on-migrate", "true");
        return configuration;
    }

    private static Map<String, String> configurationWithEmbeddedCredentials(String password) {
        Map<String, String> configuration = validConfiguration();
        configuration.put("spring.datasource.password", password);
        configuration.put(
                "spring.datasource.url",
                sessionPoolerUrl(configuration.get("spring.datasource.username"), password)
        );
        return configuration;
    }

    private static String sessionPoolerUrl(String username, String password) {
        return "jdbc:postgresql://aws-0-test-region.pooler.supabase.com:5432/postgres"
                + "?user=" + username
                + "&password=" + URLEncoder.encode(password, StandardCharsets.UTF_8)
                + "&sslmode=require";
    }

    private static Map<String, String> validProcessEnvironment() {
        Map<String, String> environment = new HashMap<>();
        environment.put("SPRING_PROFILES_ACTIVE", Phase12TestTargetValidator.PROFILE);
        Map<String, String> configuration = validConfiguration();
        environment.put("SPRING_DATASOURCE_URL", configuration.get("spring.datasource.url"));
        environment.put("SPRING_DATASOURCE_USERNAME", configuration.get("spring.datasource.username"));
        environment.put("SPRING_DATASOURCE_PASSWORD", configuration.get("spring.datasource.password"));
        environment.put("SUPABASE_URL", configuration.get("vistara.supabase.url"));
        environment.put("SUPABASE_SERVICE_ROLE_KEY", configuration.get("vistara.supabase.service-role-key"));
        environment.put("SUPABASE_JWT_ISSUER_URI", configuration.get("vistara.security.jwt.issuer-uri"));
        environment.put("SUPABASE_JWKS_URI", configuration.get("vistara.security.jwt.jwks-uri"));
        environment.put("SUPABASE_JWT_AUDIENCE", configuration.get("vistara.security.jwt.audience"));
        environment.put("VISTARA_TEST_ENVIRONMENT_CONFIRMED", configuration.get("vistara.phase12-test.confirmation"));
        environment.put("VISTARA_TEST_SUPABASE_PROJECT_REF", configuration.get("vistara.phase12-test.project-ref"));
        environment.put(
                "VISTARA_PRODUCTION_SUPABASE_PROJECT_REF",
                configuration.get("vistara.phase12-test.production-project-ref")
        );
        environment.put("VISTARA_ADMIN_BOOTSTRAP_ENABLED", "false");
        return environment;
    }

    private static MockEnvironment validTestEnvironment() {
        return validTestEnvironment(validConfiguration());
    }

    private static MockEnvironment validTestEnvironment(Map<String, String> configuration) {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles(Phase12TestTargetValidator.PROFILE);
        configuration.forEach(environment::setProperty);
        return environment;
    }

    private static HikariDataSource validDataSource() {
        return validDataSource(validConfiguration());
    }

    private static HikariDataSource validDataSource(Map<String, String> configuration) {
        HikariDataSource dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(configuration.get("spring.datasource.url"));
        dataSource.setDriverClassName("org.postgresql.Driver");
        dataSource.setUsername(configuration.get("spring.datasource.username"));
        dataSource.setPassword(configuration.get("spring.datasource.password"));
        return dataSource;
    }

    private static Flyway mockFlyway(javax.sql.DataSource dataSource) {
        Flyway flyway = mock(Flyway.class);
        Configuration configuration = mock(Configuration.class);
        when(flyway.getConfiguration()).thenReturn(configuration);
        when(configuration.getDataSource()).thenReturn(dataSource);
        return flyway;
    }

    @org.springframework.context.annotation.Configuration(proxyBeanMethods = false)
    static class FlywayAutoConfigurationTestConfiguration {

        @org.springframework.context.annotation.Bean
        DataSource dataSource() {
            return validDataSource();
        }

        @org.springframework.context.annotation.Bean
        FlywayMigrationStrategy safeMigrationStrategy(Environment environment, DataSource dataSource) {
            return flyway -> {
                Phase12TestTargetValidator.validateBeforeMigration(environment, dataSource, flyway);
                BOOT_MIGRATION_STRATEGY_INVOKED.set(true);
            };
        }
    }
}
