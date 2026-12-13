package dev.sketchizi.auth.role;

import java.util.Map;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Handles role failures for every controller; the AI advice is scoped to AI controllers, but this keeps precedence over it for 403s. */
@RestControllerAdvice
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RoleExceptionHandler {
    @ExceptionHandler(InsufficientRoleException.class)
    public ResponseEntity<Map<String, Object>> insufficientRole(InsufficientRoleException exception) {
        return ResponseEntity.status(403).cacheControl(CacheControl.noStore().cachePrivate())
            .body(RoleErrors.body(exception.required(), exception.current()));
    }
}
