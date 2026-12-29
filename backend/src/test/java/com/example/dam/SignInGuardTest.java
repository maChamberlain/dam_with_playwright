package com.example.dam;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SignInGuardTest {

	/** A clock that only moves when it is told to. */
	private static class TestClock extends Clock {
		private Instant now = Instant.parse("2026-12-28T10:00:00Z");

		void pass(Duration time) {
			now = now.plus(time);
		}

		@Override
		public Instant instant() {
			return now;
		}

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return this;
		}
	}

	private final TestClock clock = new TestClock();

	private final SignInGuard guard = new SignInGuard(clock);

	private void tryWrongly(String name, int times) {
		for (int i = 0; i < times; i++) {
			guard.begin(name);
		}
	}

	private void assertMustWait(String name, int seconds) {
		assertThatThrownBy(() -> guard.begin(name)).isInstanceOf(DamException.class)
				.hasMessage("Too many wrong passwords. Try again in " + seconds + " seconds");
	}

	@Test
	void theSixthAttemptAfterFiveWrongOnesHasToWait() {
		tryWrongly("Dana", 5);
		assertMustWait("Dana", 60);
	}

	@Test
	void theWaitGetsShorterAndEnds() {
		tryWrongly("Dana", 5);
		clock.pass(Duration.ofMillis(20_500));
		assertMustWait("Dana", 40);
		clock.pass(Duration.ofSeconds(40));
		assertThatCode(() -> guard.begin("Dana")).doesNotThrowAnyException();
	}

	@Test
	void anotherWrongOneAfterTheWaitMeansAnotherWait() {
		tryWrongly("Dana", 5);
		clock.pass(Duration.ofSeconds(61));
		tryWrongly("Dana", 1);
		assertMustWait("Dana", 60);
	}

	@Test
	void tryingDuringTheWaitDoesNotMakeItLonger() {
		tryWrongly("Dana", 5);
		clock.pass(Duration.ofSeconds(30));
		assertMustWait("Dana", 30);
		assertMustWait("Dana", 30);
	}

	@Test
	void aRightPasswordStartsTheCountAgain() {
		tryWrongly("Dana", 4);
		guard.succeeded("Dana");
		assertThatCode(() -> tryWrongly("Dana", 5)).doesNotThrowAnyException();
	}

	@Test
	void upperCaseIsNoWayAroundItAndOthersAreNotHeldUp() {
		tryWrongly("Dana", 3);
		tryWrongly("DANA", 2);
		assertMustWait("dana", 60);
		assertThatCode(() -> guard.begin("Sam")).doesNotThrowAnyException();
	}

	@Test
	void oldAttemptsAreForgotten() {
		for (int i = 0; i < 100; i++) {
			guard.begin("name" + i);
		}
		clock.pass(Duration.ofHours(1));
		guard.begin("Dana");
		assertThat(guard.remembered()).isEqualTo(1);
	}
}
