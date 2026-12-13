package dev.sketchizi.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class CsrfSameSiteResolutionTest {
    private static final String FRONTEND = "https://sketchizi.pages.dev";
    private static final String BACKEND = "https://api.sketchizi.example";

    @Test void autoUsesNoneWhenTheFrontendIsCrossOriginAndCookiesAreSecure() {
        assertEquals("None", SecurityConfig.resolveCsrfSameSite("auto", FRONTEND, BACKEND, true));
        assertEquals("None", SecurityConfig.resolveCsrfSameSite("", FRONTEND + "/", BACKEND, true));
    }

    @Test void autoKeepsLaxWhenSameOriginUnknownOrInsecure() {
        assertEquals("Lax", SecurityConfig.resolveCsrfSameSite("auto", FRONTEND, FRONTEND, true));
        assertEquals("Lax", SecurityConfig.resolveCsrfSameSite("auto", FRONTEND, "", true));
        assertEquals("Lax", SecurityConfig.resolveCsrfSameSite("auto", FRONTEND, BACKEND, false));
        assertEquals("Lax", SecurityConfig.resolveCsrfSameSite(null, "not a url", BACKEND, true));
    }

    @Test void explicitSettingsWinButNoneRequiresSecure() {
        assertEquals("None", SecurityConfig.resolveCsrfSameSite("NONE", FRONTEND, FRONTEND, true));
        assertEquals("Lax", SecurityConfig.resolveCsrfSameSite("none", FRONTEND, BACKEND, false));
        assertEquals("Strict", SecurityConfig.resolveCsrfSameSite("strict", FRONTEND, BACKEND, true));
        assertEquals("Lax", SecurityConfig.resolveCsrfSameSite("lax", FRONTEND, BACKEND, true));
    }
}
