package dev.sketchizi.auth.role;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Set;
import org.junit.jupiter.api.Test;

class UserRoleServiceTest {
    private static final String ADMIN_SUB = "109176125978131987235";
    private static final String ADMIN_EMAIL = "codebuffdev@gmail.com";
    private static final Set<String> PAID = Set.of("google:paid-sub");

    private final UserRoleService service = new UserRoleService(" " + ADMIN_SUB + " , other-sub ", " CodeBuffDev@Gmail.com ,  ",
        user -> PAID.contains(user.provider() + ":" + user.providerSubject()));

    private static AuthenticatedUser google(String sub, String email) { return new AuthenticatedUser("google", sub, email, true); }

    @Test void adminSubjectResolvesToAdmin() {
        assertEquals("admin", service.resolveRole(google(ADMIN_SUB, "someone-else@example.com")));
        assertEquals("admin", service.resolveRole(google(ADMIN_SUB, null)));
    }

    @Test void adminEmailMatchesCaseInsensitivelyAndTrimmed() {
        assertEquals("admin", service.resolveRole(google("unrelated-sub", ADMIN_EMAIL)));
        assertEquals("admin", service.resolveRole(google("unrelated-sub", "  CODEBUFFDEV@gmail.COM ")));
    }

    @Test void paidUserWithoutAdminMatchIsPro() {
        assertEquals("pro", service.resolveRole(google("paid-sub", "paid@example.com")));
    }

    @Test void standardUserIsFree() {
        assertEquals("free", service.resolveRole(google("plain-sub", "plain@example.com")));
        assertEquals("free", service.resolveRole(google("plain-sub", null)));
        assertEquals("free", service.resolveRole(null));
    }

    @Test void adminBeatsPaid() {
        UserRoleService both = new UserRoleService(ADMIN_SUB, "", user -> true);
        assertEquals("admin", both.resolveRole(google(ADMIN_SUB, null)));
        assertEquals("pro", both.resolveRole(google("x", null)));
    }

    @Test void githubIdentityNeverMatchesGoogleSubjectOrEmailAdmin() {
        AuthenticatedUser sameNumber = new AuthenticatedUser("github", ADMIN_SUB, ADMIN_EMAIL, true);
        assertNull(sameNumber.getGoogleSubject());
        assertEquals("free", service.resolveRole(sameNumber));
        assertEquals("free", service.resolveRole(AuthenticatedUser.fromAccountSubject("github:" + ADMIN_SUB, ADMIN_EMAIL)));
    }

    @Test void unverifiedGoogleEmailDoesNotGrantAdmin() {
        assertEquals("free", service.resolveRole(new AuthenticatedUser("google", "x", ADMIN_EMAIL, false)));
    }

    @Test void accountSubjectUsesBareGoogleSubject() {
        AuthenticatedUser user = AuthenticatedUser.fromAccountSubject(ADMIN_SUB, null);
        assertEquals(ADMIN_SUB, user.getGoogleSubject());
        assertTrue(service.isConfiguredAdmin(user));
    }

    @Test void emptyConfigurationNeverGrantsAdmin() {
        UserRoleService empty = new UserRoleService("", null, user -> false);
        assertFalse(empty.isConfiguredAdmin(google("", "")));
        assertEquals("free", empty.resolveRole(google("", "")));
    }

    @Test void planMirrorsRole() {
        assertEquals("admin", service.resolvePlan(google(ADMIN_SUB, null)));
        assertEquals("pro", service.resolvePlan(google("paid-sub", null)));
        assertEquals("free", service.resolvePlan(google("plain", null)));
    }

    @Test void roleParsingDefaultsToFree() {
        assertEquals(UserRole.PRO, UserRole.parse(" PRO "));
        assertEquals(UserRole.FREE, UserRole.parse("superuser"));
        assertEquals(UserRole.FREE, UserRole.parse(null));
        assertTrue(UserRole.ADMIN.atLeast(UserRole.PRO));
        assertFalse(UserRole.FREE.atLeast(UserRole.PRO));
    }
}
