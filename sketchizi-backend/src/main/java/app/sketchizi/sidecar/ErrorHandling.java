package app.sketchizi.sidecar;

import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

/** The frontend reads { error, code, hint } from failed responses. */
@RestControllerAdvice
public class ErrorHandling {

  @ExceptionHandler(ResponseStatusException.class)
  public ResponseEntity<Map<String, Object>> status(ResponseStatusException e) {
    return body(HttpStatus.valueOf(e.getStatusCode().value()), e.getReason(), "request_failed", null);
  }

  @ExceptionHandler(DataAccessException.class)
  public ResponseEntity<Map<String, Object>> db(DataAccessException e) {
    Throwable root = e.getMostSpecificCause();
    return body(HttpStatus.SERVICE_UNAVAILABLE, "Could not reach PostgreSQL: " + root.getMessage(), "db_unreachable",
        "Check that the Postgres container is running and the credentials match.");
  }

  private static ResponseEntity<Map<String, Object>> body(HttpStatus s, String error, String code, String hint) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("error", error == null ? s.getReasonPhrase() : error);
    m.put("code", code);
    if (hint != null) m.put("hint", hint);
    return ResponseEntity.status(s).body(m);
  }
}
