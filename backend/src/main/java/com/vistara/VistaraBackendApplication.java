package com.vistara;

import com.vistara.config.Phase12TestTargetValidator;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/**
 * Entry point for the Vistara Campus Network backend service.
 */
@SpringBootApplication
@ConfigurationPropertiesScan
public class VistaraBackendApplication {

    public static void main(String[] args) {
        if (args.length == 1 && "--verify-phase12-target".equals(args[0])) {
            Phase12TestTargetValidator.validateProcessEnvironment(System.getenv(), System.getProperties());
            System.out.println("Phase 12 test target validation passed; no database connection was attempted.");
            return;
        }
        SpringApplication.run(VistaraBackendApplication.class, args);
    }
}
