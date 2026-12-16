package com.vistara.question;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;

@Configuration
class QuestionTimeConfig {
    @Bean
    Clock questionClock() {
        return Clock.systemUTC();
    }
}
