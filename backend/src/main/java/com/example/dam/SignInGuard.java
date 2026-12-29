package com.example.dam;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/** Makes guessing passwords slow: after several wrong ones in a row for a name, there is a wait. */
@Component
class SignInGuard {

	private static final int FREE_ATTEMPTS = 5;

	private static final Duration WAIT = Duration.ofMinutes(1);

	/** After this long without an attempt, a name starts again. */
	private static final Duration MEMORY = Duration.ofMinutes(15);

	private record Attempts(int count, Instant last) {
	}

	private final Map<String, Attempts> byName = new HashMap<>();

	private final Clock clock;

	@Autowired
	SignInGuard() {
		this(Clock.systemUTC());
	}

	SignInGuard(Clock clock) {
		this.clock = clock;
	}

	/**
	 * Call before looking at a password. It counts as wrong until {@link #succeeded}, so that many attempts at
	 * the same moment are counted too.
	 */
	synchronized void begin(String name) {
		Instant now = clock.instant();
		byName.values().removeIf(attempts -> attempts.last().plus(MEMORY).isBefore(now));
		Attempts before = byName.getOrDefault(key(name), new Attempts(0, now));
		if (before.count() >= FREE_ATTEMPTS) {
			Duration left = Duration.between(now, before.last().plus(WAIT));
			if (left.isPositive()) {
				long seconds = left.plusMillis(999).toSeconds();
				throw DamException.tooManyAttempts("Too many wrong passwords. Try again in " + seconds + " seconds");
			}
		}
		byName.put(key(name), new Attempts(before.count() + 1, now));
	}

	synchronized void succeeded(String name) {
		byName.remove(key(name));
	}

	synchronized int remembered() {
		return byName.size();
	}

	private static String key(String name) {
		return name.toLowerCase(Locale.ROOT);
	}
}
