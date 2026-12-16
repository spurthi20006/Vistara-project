package com.vistara.hackathon;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

import java.time.Clock;

@Configuration
@EnableScheduling
public class HackathonTimeConfiguration {

    @Bean
    Clock hackathonClock() {
        return Clock.systemUTC();
    }
}
