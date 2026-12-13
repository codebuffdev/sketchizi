package dev.sketchizi.auth;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication(scanBasePackages = "dev.sketchizi")
public class SketchiziAuthApplication {
    public static void main(String[] args) { SpringApplication.run(SketchiziAuthApplication.class, args); }
}
