package com.icy.icy_backend.service.utils;

import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Locale;
import java.util.OptionalLong;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Lit le réglage du minuteur publié par exec.xyxyll.com (code sous licence MIT) : l'ancre et les durées
 * sont des constantes de son script, la version du jeu une ligne de sa page.
 */
final class ExecutiveHangarSourceParser {
    private static final Pattern INITIAL_OPEN_TIME = Pattern.compile(
            "INITIAL_OPEN_TIME\\s*=\\s*new\\s+Date\\(\\s*['\"]([^'\"]+)['\"]\\s*\\)");
    private static final Pattern OPEN_DURATION = Pattern.compile("\\bOPEN_DURATION\\s*=\\s*(\\d+)\\s*;");
    private static final Pattern CLOSE_DURATION = Pattern.compile("\\bCLOSE_DURATION\\s*=\\s*(\\d+)\\s*;");
    private static final Pattern DESIGN_ONLINE_MIN = Pattern.compile("\\bDESIGN_ONLINE_MIN\\s*=\\s*(\\d+)\\s*;");
    private static final Pattern DESIGN_OFFLINE_MIN = Pattern.compile("\\bDESIGN_OFFLINE_MIN\\s*=\\s*(\\d+)\\s*;");
    private static final Pattern CYCLE_DRIFT_MS = Pattern.compile("\\bCYCLE_DRIFT_MS\\s*=\\s*(-?\\d+)\\s*;");
    private static final Pattern VERSION_LINE = Pattern.compile(
            "Updated\\s+([A-Za-z]+\\s+\\d{1,2},\\s+\\d{4})\\s+for\\s+Star\\s+Citizen\\s+Patch\\s+([0-9A-Za-z][0-9A-Za-z.\\-]*)"
                    + "(?:\\s*\\(\\s*Server\\s+Version\\s+(\\d+)\\s*\\))?");
    private static final DateTimeFormatter SOURCE_DATE = DateTimeFormatter.ofPattern("MMMM d, yyyy", Locale.ENGLISH);

    private static final long MINUTE_MS = Duration.ofMinutes(1).toMillis();
    private static final long MIN_OPEN_MS = 30 * MINUTE_MS;
    private static final long MAX_OPEN_MS = 120 * MINUTE_MS;
    private static final long MIN_CLOSE_MS = 60 * MINUTE_MS;
    private static final long MAX_CLOSE_MS = 240 * MINUTE_MS;
    private static final OffsetDateTime EARLIEST_ANCHOR = OffsetDateTime.parse("2024-01-01T00:00:00Z");
    private static final int GAME_VERSION_MAX_LENGTH = 20;

    private ExecutiveHangarSourceParser() {
    }

    static boolean holdsTimer(String script) {
        return script != null && INITIAL_OPEN_TIME.matcher(script).find();
    }

    static ExecutiveHangarSourceTimer parse(String html, String script, OffsetDateTime now) {
        OffsetDateTime initialOpenTime = initialOpenTime(script, now);
        long[] durations = durations(script);

        String gameVersion = null;
        String serverVersion = null;
        LocalDate sourceUpdatedOn = null;
        Matcher version = VERSION_LINE.matcher(html == null ? "" : html);
        if (version.find() && version.group(2).length() <= GAME_VERSION_MAX_LENGTH) {
            gameVersion = version.group(2);
            serverVersion = version.group(3);
            sourceUpdatedOn = sourceDate(version.group(1));
        }
        return new ExecutiveHangarSourceTimer(
                initialOpenTime, durations[0], durations[1], gameVersion, serverVersion, sourceUpdatedOn);
    }

    private static OffsetDateTime initialOpenTime(String script, OffsetDateTime now) {
        Matcher matcher = INITIAL_OPEN_TIME.matcher(script == null ? "" : script);
        if (!matcher.find()) {
            throw new ExecutiveHangarSourceException("Ancre du cycle introuvable dans le script de la source");
        }
        OffsetDateTime value;
        try {
            value = OffsetDateTime.parse(matcher.group(1));
        } catch (DateTimeParseException exception) {
            throw new ExecutiveHangarSourceException("Ancre du cycle illisible : " + matcher.group(1), exception);
        }
        if (value.isBefore(EARLIEST_ANCHOR) || value.isAfter(now.plusDays(7))) {
            throw new ExecutiveHangarSourceException("Ancre du cycle hors limites : " + matcher.group(1));
        }
        return value;
    }

    /** Durées écrites en clair, sinon recalculées comme le fait le script : cycle prévu plus dérive, partagé au prorata. */
    private static long[] durations(String script) {
        OptionalLong open = number(OPEN_DURATION, script);
        OptionalLong close = number(CLOSE_DURATION, script);
        long openMs;
        long closeMs;
        if (open.isPresent() && close.isPresent()) {
            openMs = open.getAsLong();
            closeMs = close.getAsLong();
        } else {
            OptionalLong onlineMin = number(DESIGN_ONLINE_MIN, script);
            OptionalLong offlineMin = number(DESIGN_OFFLINE_MIN, script);
            if (onlineMin.isEmpty() || offlineMin.isEmpty() || onlineMin.getAsLong() + offlineMin.getAsLong() == 0) {
                throw new ExecutiveHangarSourceException("Durées du cycle introuvables dans le script de la source");
            }
            long designOnlineMs = onlineMin.getAsLong() * MINUTE_MS;
            long designCycleMs = (onlineMin.getAsLong() + offlineMin.getAsLong()) * MINUTE_MS;
            long cycleMs = designCycleMs + number(CYCLE_DRIFT_MS, script).orElse(0);
            openMs = Math.round((double) cycleMs * designOnlineMs / designCycleMs);
            closeMs = cycleMs - openMs;
        }
        if (openMs < MIN_OPEN_MS || openMs > MAX_OPEN_MS || closeMs < MIN_CLOSE_MS || closeMs > MAX_CLOSE_MS) {
            throw new ExecutiveHangarSourceException(
                    "Durées du cycle hors limites : " + openMs + " ms en ligne, " + closeMs + " ms hors ligne");
        }
        return new long[]{openMs, closeMs};
    }

    private static OptionalLong number(Pattern pattern, String script) {
        Matcher matcher = pattern.matcher(script == null ? "" : script);
        if (!matcher.find()) return OptionalLong.empty();
        try {
            return OptionalLong.of(Long.parseLong(matcher.group(1)));
        } catch (NumberFormatException exception) {
            return OptionalLong.empty();
        }
    }

    private static LocalDate sourceDate(String value) {
        try {
            return LocalDate.parse(value.replaceAll("\\s+", " "), SOURCE_DATE);
        } catch (DateTimeParseException exception) {
            return null;
        }
    }
}
