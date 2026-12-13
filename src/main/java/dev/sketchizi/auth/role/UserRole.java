package dev.sketchizi.auth.role;

import java.util.Locale;

/** Canonical account roles, ordered by privilege. The wire form is always lowercase. */
public enum UserRole {
    FREE("free", 0),
    PRO("pro", 1),
    ADMIN("admin", 2);

    private final String wire;
    private final int rank;

    UserRole(String wire, int rank) { this.wire = wire; this.rank = rank; }

    /** Lowercase value used in JSON payloads and the database ("free" | "pro" | "admin"). */
    public String wire() { return wire; }

    public boolean atLeast(UserRole required) { return rank >= required.rank; }

    /** Parses a wire value; unknown or blank values are treated as FREE. */
    public static UserRole parse(String value) {
        if (value == null) return FREE;
        String normalized = value.trim().toLowerCase(Locale.ROOT);
        for (UserRole role : values()) if (role.wire.equals(normalized)) return role;
        return FREE;
    }
}
