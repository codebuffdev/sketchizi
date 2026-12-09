package app.sketchizi.sidecar;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.CorsFilter;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Lets the hosted app (https://sketchizi.pages.dev) and any http://localhost:* dev server call this sidecar
 * directly from the browser, including the custom X-Sketchizi-DB-Config header.
 */
@Configuration
public class CorsConfig {

  @Bean
  public FilterRegistrationBean<CorsFilter> corsFilter(@Value("${sketchizi.cors.allowed-origins}") String origins) {
    CorsConfiguration cfg = new CorsConfiguration();
    for (String origin : origins.split(",")) {
      if (!origin.isBlank()) cfg.addAllowedOriginPattern(origin.trim());
    }
    cfg.addAllowedMethod("*");
    cfg.addAllowedHeader("*"); // includes Authorization, X-Sketchizi-DB-Config, If-Match
    cfg.addExposedHeader("ETag");
    cfg.setAllowCredentials(false);
    cfg.setMaxAge(600L);
    UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/**", cfg);
    FilterRegistrationBean<CorsFilter> bean = new FilterRegistrationBean<>(new CorsFilter(source));
    // Must run AFTER the private-network filter below: on a valid preflight Spring's CorsFilter writes the
    // response and returns WITHOUT calling the rest of the chain, so a filter ordered after it never runs.
    bean.setOrder(Ordered.HIGHEST_PRECEDENCE + 1);
    return bean;
  }

  /**
   * Chrome's Private Network Access: a public HTTPS page calling http://localhost sends a preflight with
   * Access-Control-Request-Private-Network and requires this header back.
   * Ordered BEFORE the CorsFilter (see above); otherwise the header is never sent and every save (PUT/POST with
   * custom headers, so always preflighted) fails in the browser with "Failed to fetch".
   */
  @Bean
  public FilterRegistrationBean<OncePerRequestFilter> privateNetworkFilter() {
    OncePerRequestFilter filter = new OncePerRequestFilter() {
      @Override
      protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
          throws ServletException, IOException {
        if ("OPTIONS".equalsIgnoreCase(req.getMethod())
            && "true".equalsIgnoreCase(req.getHeader("Access-Control-Request-Private-Network"))) {
          res.setHeader("Access-Control-Allow-Private-Network", "true");
        }
        chain.doFilter(req, res);
      }
    };
    FilterRegistrationBean<OncePerRequestFilter> bean = new FilterRegistrationBean<>(filter);
    bean.setOrder(Ordered.HIGHEST_PRECEDENCE);
    return bean;
  }
}
