package dev.sketchizi.ai.security;

public record AiAccountPrincipal(String accountId, String email, boolean admin) {
    public AiAccountPrincipal(String accountId) { this(accountId, "", false); }
}
