package com.vistara.admin;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Controlled opt-in properties for provisioning the initial Vistara Admin account.
 */
@Getter
@Setter
@ConfigurationProperties(prefix = "vistara.admin.bootstrap")
public class AdminBootstrapProperties {

    private boolean enabled = false;
    private String email;
    private String password;
    private String fullName = "Vistara Administrator";
}
