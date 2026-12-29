package com.example.dam;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.RepositoryException;
import javax.jcr.Session;

import org.apache.jackrabbit.commons.JcrUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

/** Who can sign in. They are kept in the store, outside the assets. There is always at least one owner. */
@Service
class AccountService {

	static final String ROOT = "/var/dam/accounts";

	private static final int MAX_NAME = 50;

	private static final int MIN_PASSWORD = 8;

	/** What bcrypt can take. */
	private static final int MAX_PASSWORD_BYTES = 72;

	private static final Logger log = LoggerFactory.getLogger(AccountService.class);

	private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

	/** Compared with when there is no such account, so that the time it takes does not tell. */
	private final String nobody = encoder.encode(UUID.randomUUID().toString());

	private final DamContent content;

	private final SignInGuard guard;

	AccountService(DamContent content, SignInGuard guard, @Value("${dam.reset.owner:}") String resetOwner)
			throws RepositoryException {
		this.content = content;
		this.guard = guard;
		content.inSession(session -> {
			JcrUtils.getOrCreateByPath(ROOT, "nt:unstructured", session);
			session.save();
			return null;
		});
		if (!resetOwner.isBlank()) {
			reset(resetOwner.strip());
		}
	}

	boolean isSetUp() throws RepositoryException {
		return content.inSession(session -> session.getNode(ROOT).hasNodes());
	}

	/** Makes the first account, which is an owner. Refused once there is one. */
	SignedIn createFirst(String name, String password) throws RepositoryException {
		String cleaned = cleaned(name);
		String hash = hash(password);
		return content.inSession(session -> content.change(session, current -> {
			if (current.getNode(ROOT).hasNodes()) {
				throw DamException.conflict("There already is an owner. Sign in instead");
			}
			return signedIn(add(current, cleaned, hash, Role.OWNER));
		}));
	}

	/** Checks a name and password. Does not tell which of them was wrong. */
	SignedIn signIn(String name, String password) throws RepositoryException {
		String given = name == null ? "" : name.strip();
		guard.begin(given);
		return content.inSession(session -> {
			Node node = byName(session, given);
			if (!matches(password, node == null ? nobody : node.getProperty("password").getString()) || node == null) {
				throw DamException.notSignedIn("The name or password is wrong");
			}
			guard.succeeded(given);
			return signedIn(node);
		});
	}

	/** The account of a session as it is now. Empty if it has gone or its password has changed. */
	Optional<Account> current(SignedIn session) throws RepositoryException {
		return content.inSession(jcr -> {
			String path = ROOT + "/" + session.account().id();
			if (!jcr.nodeExists(path)) {
				return Optional.<Account>empty();
			}
			SignedIn now = signedIn(jcr.getNode(path));
			return now.stamp().equals(session.stamp()) ? Optional.of(now.account()) : Optional.<Account>empty();
		});
	}

	/** Changes someone's own password, and returns what their session continues with. */
	SignedIn changeOwnPassword(Account account, String current, String next) throws RepositoryException {
		guard.begin(account.name());
		String before = content.inSession(session -> existing(session, account.id()).getProperty("password").getString());
		if (!matches(current, before)) {
			throw DamException.invalid("The current password is wrong");
		}
		guard.succeeded(account.name());
		return savePassword(account.id(), next);
	}

	/** Gives someone else a new password. */
	Account setPassword(String id, String password, Account by) throws RepositoryException {
		if (id.equals(by.id())) {
			throw DamException.invalid("Use your current password to change your own");
		}
		return savePassword(id, password).account();
	}

	private SignedIn savePassword(String id, String password) throws RepositoryException {
		String hash = hash(password);
		return content.inSession(session -> content.change(session, current -> {
			Node node = existing(current, id);
			node.setProperty("password", hash);
			node.setProperty("stamp", UUID.randomUUID().toString());
			return signedIn(node);
		}));
	}

	/** Everyone, in name order. */
	List<Account> list() throws RepositoryException {
		return content.inSession(session -> {
			List<Account> accounts = new ArrayList<>();
			for (Node node : nodes(session)) {
				accounts.add(accountOf(node));
			}
			accounts.sort(Comparator.comparing(Account::name, String.CASE_INSENSITIVE_ORDER));
			return accounts;
		});
	}

	Account get(String id) throws RepositoryException {
		return content.inSession(session -> accountOf(existing(session, id)));
	}

	Account add(String name, String password, Role role) throws RepositoryException {
		String cleaned = cleaned(name);
		String hash = hash(password);
		return content.inSession(session -> content.change(session,
				current -> accountOf(add(current, cleaned, hash, role == null ? Role.USER : role))));
	}

	/** Returns the account that has gone. */
	Account remove(String id) throws RepositoryException {
		return content.inSession(session -> content.change(session, current -> {
			Node node = existing(current, id);
			Account account = accountOf(node);
			requireAnotherOwner(current, account);
			node.remove();
			return account;
		}));
	}

	Account setRole(String id, Role role) throws RepositoryException {
		if (role == null) {
			throw DamException.invalid("Say whether it is an owner or a user");
		}
		return content.inSession(session -> content.change(session, current -> {
			Node node = existing(current, id);
			if (role != Role.OWNER) {
				requireAnotherOwner(current, accountOf(node));
			}
			node.setProperty("role", role.name());
			return accountOf(node);
		}));
	}

	/** Called inside a change, of which there is one at a time, so two owners cannot both go. */
	private static void requireAnotherOwner(Session session, Account account) throws RepositoryException {
		for (Node node : nodes(session)) {
			Account other = accountOf(node);
			if (other.role() == Role.OWNER && !other.id().equals(account.id())) {
				return;
			}
		}
		if (account.role() == Role.OWNER) {
			throw DamException.conflict("There must be at least one owner. Make someone else an owner first");
		}
	}

	/** For an owner who forgot the password. Whoever can start the server can read the new one in its log. */
	private void reset(String name) throws RepositoryException {
		List<Account> owners = list().stream().filter(account -> account.role() == Role.OWNER).toList();
		Optional<Account> owner = owners.stream().filter(account -> account.name().equalsIgnoreCase(name)).findFirst();
		if (owner.isEmpty()) {
			log.warn("No owner is called {}. The owners are: {}", name,
					owners.stream().map(Account::name).collect(Collectors.joining(", ")));
			return;
		}
		byte[] random = new byte[8];
		new SecureRandom().nextBytes(random);
		String password = HexFormat.of().formatHex(random);
		savePassword(owner.get().id(), password);
		log.warn("The new password of {} is {}", owner.get().name(), password);
		log.warn("Change it after signing in, and start without DAM_RESET_OWNER, or it changes at every start");
	}

	private Node add(Session session, String name, String hash, Role role) throws RepositoryException {
		if (byName(session, name) != null) {
			throw DamException.duplicate("An account with that name already exists");
		}
		Node node = session.getNode(ROOT).addNode(UUID.randomUUID().toString());
		node.setProperty("name", name);
		node.setProperty("password", hash);
		node.setProperty("role", role.name());
		node.setProperty("stamp", UUID.randomUUID().toString());
		return node;
	}

	private static List<Node> nodes(Session session) throws RepositoryException {
		List<Node> nodes = new ArrayList<>();
		NodeIterator found = session.getNode(ROOT).getNodes();
		while (found.hasNext()) {
			nodes.add(found.nextNode());
		}
		return nodes;
	}

	/** Null if there is none. */
	private static Node byName(Session session, String name) throws RepositoryException {
		for (Node node : nodes(session)) {
			if (node.getProperty("name").getString().equalsIgnoreCase(name)) {
				return node;
			}
		}
		return null;
	}

	private static Node existing(Session session, String id) throws RepositoryException {
		// Compared with the ones there are, so that no id can lead anywhere else.
		for (Node node : nodes(session)) {
			if (node.getName().equals(id)) {
				return node;
			}
		}
		throw DamException.notFound("Account not found");
	}

	private static Account accountOf(Node node) throws RepositoryException {
		return new Account(node.getName(), node.getProperty("name").getString(),
				Role.valueOf(node.getProperty("role").getString()));
	}

	private static SignedIn signedIn(Node node) throws RepositoryException {
		return new SignedIn(accountOf(node), node.getProperty("stamp").getString());
	}

	private static String cleaned(String name) {
		String cleaned = name == null ? "" : name.strip();
		if (cleaned.isEmpty() || cleaned.length() > MAX_NAME) {
			throw DamException.invalid("A name must have 1 to " + MAX_NAME + " characters");
		}
		if (cleaned.chars().anyMatch(Character::isISOControl)) {
			throw DamException.invalid("A name cannot contain line breaks or other control characters");
		}
		return cleaned;
	}

	private String hash(String password) {
		if (password == null || password.length() < MIN_PASSWORD) {
			throw DamException.invalid("A password needs at least " + MIN_PASSWORD + " characters");
		}
		if (isTooLong(password)) {
			throw DamException.invalid("The password is too long");
		}
		return encoder.encode(password);
	}

	private boolean matches(String password, String hash) {
		boolean possible = password != null && !isTooLong(password);
		return encoder.matches(possible ? password : "", hash) && possible;
	}

	private static boolean isTooLong(String password) {
		return password.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES;
	}
}
