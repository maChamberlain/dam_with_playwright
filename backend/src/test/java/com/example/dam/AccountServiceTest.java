package com.example.dam;

import java.time.Clock;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * What the API tests cannot try on the server they share: the first owner, and the last one. The rest is
 * in e2e/tests/api/accounts.spec.ts.
 */
@ExtendWith(OutputCaptureExtension.class)
class AccountServiceTest {

	private static final String LAST = "There must be at least one owner. Make someone else an owner first";

	private RepositoryConfig.Storage storage;

	private DamContent content;

	private AccountService accounts;

	@BeforeEach
	void start() throws Exception {
		storage = new RepositoryConfig().storage("", true);
		content = new DamContent(storage.repository());
		accounts = service("");
	}

	@AfterEach
	void stop() throws Exception {
		storage.close();
	}

	private AccountService service(String resetOwner) throws Exception {
		return new AccountService(content, new SignInGuard(Clock.systemUTC()), resetOwner);
	}

	private Account first() throws Exception {
		return accounts.createFirst("Martin", "correct horse").account();
	}

	@Test
	void onlyTheFirstAccountCanBeMadeWithoutSigningIn() throws Exception {
		assertThat(accounts.isSetUp()).isFalse();
		assertThat(first().role()).isEqualTo(Role.OWNER);
		assertThat(accounts.isSetUp()).isTrue();
		assertThatThrownBy(() -> accounts.createFirst("Mallory", "correct horse"))
				.hasMessage("There already is an owner. Sign in instead");
	}

	@Test
	void theLastOwnerCannotBeRemovedOrMadeAGeneralUser() throws Exception {
		Account owner = first();
		accounts.add("Dana", "correct horse", Role.USER);

		assertThatThrownBy(() -> accounts.remove(owner.id())).hasMessage(LAST);
		assertThatThrownBy(() -> accounts.setRole(owner.id(), Role.USER)).hasMessage(LAST);

		assertThat(accounts.list()).extracting(Account::role).containsExactlyInAnyOrder(Role.OWNER, Role.USER);
		assertThat(accounts.setRole(owner.id(), Role.OWNER).role()).isEqualTo(Role.OWNER);
	}

	@Test
	void anAgentIsNoOwnerAndCannotBecomeOne() throws Exception {
		Account owner = first();
		Account agent = accounts.addAgent("Editor").account();

		assertThatThrownBy(() -> accounts.remove(owner.id())).hasMessage(LAST);
		assertThatThrownBy(() -> accounts.setRole(agent.id(), Role.OWNER))
				.hasMessage("An agent stays an agent, and nobody else can become one");
		assertThatThrownBy(() -> accounts.setRole(owner.id(), Role.AGENT))
				.hasMessage("An agent stays an agent, and nobody else can become one");
	}

	@Test
	void keysAreNotStoredAsTheyAre() throws Exception {
		AccountService.NewKey agent = accounts.addAgent("Editor");
		String stored = content.<String, RuntimeException>inSession(session -> session
				.getNode(AccountService.ROOT + "/" + agent.account().id()).getProperty("key").getString());

		assertThat(agent.key()).startsWith("dam_").hasSizeGreaterThan(40);
		assertThat(stored).hasSize(64).doesNotContain(agent.key());
		// Knowing what is stored is worth nothing.
		assertThat(accounts.byKey(stored)).isEmpty();
		assertThat(accounts.byKey(agent.key())).contains(agent.account());
	}

	@Test
	void anOwnerCanGoOnceThereIsAnother() throws Exception {
		Account owner = first();
		Account dana = accounts.add("Dana", "correct horse", Role.USER);
		accounts.setRole(dana.id(), Role.OWNER);

		accounts.remove(owner.id());

		assertThat(accounts.list()).extracting(Account::name).containsExactly("Dana");
		assertThatThrownBy(() -> accounts.remove(dana.id())).hasMessage(LAST);
	}

	@Test
	void twoOwnersCannotRemoveEachOtherAtTheSameMoment() throws Exception {
		first();
		accounts.add("Dana", "correct horse", Role.OWNER);
		try (var threads = Executors.newFixedThreadPool(2)) {
			for (int round = 0; round < 20; round++) {
				List<Account> both = accounts.list();
				threads.invokeAll(both.stream().<Callable<Void>>map(each -> () -> {
					accounts.remove(each.id());
					return null;
				}).toList());

				assertThat(accounts.list()).hasSize(1);
				String missing = accounts.list().getFirst().name().equals("Dana") ? "Martin" : "Dana";
				accounts.add(missing, "correct horse", Role.OWNER);
			}
		}
	}

	@Test
	void anOwnerWhoForgotThePasswordGetsANewOneAtStartup(CapturedOutput output) throws Exception {
		SignedIn before = accounts.createFirst("Martin", "correct horse");

		AccountService restarted = service("martin");

		var line = java.util.regex.Pattern.compile("new password of Martin is (\\S+)").matcher(output);
		assertThat(line.find()).isTrue();
		assertThat(restarted.signIn("Martin", line.group(1)).account().id()).isEqualTo(before.account().id());
		assertThat(restarted.current(before)).isEmpty();
	}

	@Test
	void onlyAnOwnerCanBeReset(CapturedOutput output) throws Exception {
		first();
		accounts.add("Dana", "correct horse", Role.USER);

		service("Dana");

		assertThat(output).contains("No owner is called Dana. The owners are: Martin");
		assertThat(accounts.signIn("Dana", "correct horse").account().name()).isEqualTo("Dana");
	}

	@Test
	void passwordsAreNotStoredAsTheyAre() throws Exception {
		first();
		String stored = content.<String, RuntimeException>inSession(
				session -> session.getNode(AccountService.ROOT).getNodes().nextNode().getProperty("password").getString());
		assertThat(stored).startsWith("$2").doesNotContain("correct horse");
	}
}
