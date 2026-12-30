package com.project.authservice.config;

import com.project.common.activity.ActivityLog;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;

@Configuration
public class ActivityConfig {

  @Bean
  ActivityLog activityLog(JdbcTemplate jdbc, PlatformTransactionManager transactions) {
    return new ActivityLog(jdbc, transactions, "auth_activity");
  }
}
