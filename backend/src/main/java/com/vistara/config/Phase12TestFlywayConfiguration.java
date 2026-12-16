package com.vistara.config;

import org.springframework.boot.autoconfigure.flyway.FlywayMigrationStrategy;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;

import javax.sql.DataSource;

@Configuration(proxyBeanMethods = false)
@Profile(Phase12TestTargetValidator.PROFILE)
public class Phase12TestFlywayConfiguration {

    @Bean
    FlywayMigrationStrategy phase12TestFlywayMigrationStrategy(
            Environment environment,
            DataSource dataSource
    ) {
        return new Phase12TestFlywayMigrationStrategy(environment, dataSource);
    }
}
