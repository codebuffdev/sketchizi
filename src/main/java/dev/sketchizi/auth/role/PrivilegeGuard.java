package dev.sketchizi.auth.role;

import org.springframework.stereotype.Component;

/**
 * Service-level entitlement check for logic that is not a plain route (for example private GitHub
 * repository linking when GITHUB_REPOSITORY_AUTHORIZATION_ENABLED is on):
 * {@code guard.requireAtLeast(AuthenticatedUser.from(principal), UserRole.PRO);}
 */
@Component
public class PrivilegeGuard {
    private final UserRoleService roles;

    public PrivilegeGuard(UserRoleService roles) { this.roles = roles; }

    public UserRole requireAtLeast(AuthenticatedUser user, UserRole required) {
        UserRole current = roles.resolve(user);
        if (!current.atLeast(required)) throw new InsufficientRoleException(required, current);
        return current;
    }
}
