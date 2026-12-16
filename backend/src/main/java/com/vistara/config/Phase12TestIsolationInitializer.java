package com.vistara.config;

import org.springframework.context.ApplicationContextInitializer;
import org.springframework.context.ConfigurableApplicationContext;

public class Phase12TestIsolationInitializer
        implements ApplicationContextInitializer<ConfigurableApplicationContext> {

    @Override
    public void initialize(ConfigurableApplicationContext applicationContext) {
        Phase12TestTargetValidator.validateIfRequired(applicationContext.getEnvironment());
    }
}
