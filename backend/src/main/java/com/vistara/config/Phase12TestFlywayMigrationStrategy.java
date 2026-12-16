package com.vistara.config;

import org.flywaydb.core.Flyway;
import org.springframework.boot.autoconfigure.flyway.FlywayMigrationStrategy;
import org.springframework.core.env.Environment;

import javax.sql.DataSource;

public final class Phase12TestFlywayMigrationStrategy implements FlywayMigrationStrategy {

    private final Environment environment;
    private final DataSource applicationDataSource;

    public Phase12TestFlywayMigrationStrategy(Environment environment, DataSource applicationDataSource) {
        this.environment = environment;
        this.applicationDataSource = applicationDataSource;
    }

    @Override
    public void migrate(Flyway flyway) {
        Phase12TestTargetValidator.validateBeforeMigration(environment, applicationDataSource, flyway);
        flyway.migrate();
    }
}
