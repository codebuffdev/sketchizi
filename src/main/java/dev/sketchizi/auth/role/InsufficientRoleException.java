package dev.sketchizi.auth.role;

public class InsufficientRoleException extends RuntimeException {
    private final UserRole required;
    private final UserRole current;

    public InsufficientRoleException(UserRole required, UserRole current) {
        super(RoleErrors.messageFor(required));
        this.required = required;
        this.current = current;
    }
    public UserRole required() { return required; }
    public UserRole current() { return current; }
}
