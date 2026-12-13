package dev.sketchizi.workspace;

import javax.sql.DataSource;
import org.springframework.beans.BeansException;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class ByodbDataSourceConfiguration {
    @Bean
    static BeanPostProcessor byodbRoutingDataSourcePostProcessor() {
        return new BeanPostProcessor() {
            @Override
            public Object postProcessAfterInitialization(Object bean, String beanName) throws BeansException {
                if ("dataSource".equals(beanName) && bean instanceof DataSource ds && !(ds instanceof ByodbRoutingDataSource)) {
                    return new ByodbRoutingDataSource(ds);
                }
                return bean;
            }
        };
    }
}
