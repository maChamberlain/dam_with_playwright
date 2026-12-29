package com.example.dam;

import java.time.Instant;
import java.util.Calendar;

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.context.SecurityContextHolder;

/** Notes who did what: on the files, and in the server log. */
final class Who {

	static final String MIXIN = "dam:tracked";

	private static final Logger log = LoggerFactory.getLogger("dam.changes");

	private Who() {
	}

	/** Whoever sent the request that is being answered, or null outside of one. */
	static Account account() {
		var authentication = SecurityContextHolder.getContext().getAuthentication();
		return authentication != null && authentication.getPrincipal() instanceof Account account ? account : null;
	}

	static String name() {
		Account account = account();
		return account == null ? null : account.name();
	}

	/** Names are kept rather than accounts, so that they stay when an account goes. The caller saves. */
	static void uploaded(Node file) throws RepositoryException {
		changed(file);
		file.setProperty("dam:uploadedBy", name());
	}

	/** The caller saves. */
	static void changed(Node file) throws RepositoryException {
		file.addMixin(MIXIN);
		file.setProperty("dam:changedBy", name());
		file.setProperty("dam:changed", Calendar.getInstance());
	}

	/** Null for what was done before there were accounts. */
	static String uploadedBy(Node file) throws RepositoryException {
		return file.hasProperty("dam:uploadedBy") ? file.getProperty("dam:uploadedBy").getString() : null;
	}

	static String changedBy(Node file) throws RepositoryException {
		return file.hasProperty("dam:changedBy") ? file.getProperty("dam:changedBy").getString() : null;
	}

	static Instant changedAt(Node file) throws RepositoryException {
		return file.hasProperty("dam:changed") ? file.getProperty("dam:changed").getDate().toInstant() : null;
	}

	/** One line for each change. Call it after the change has worked. */
	static void log(String did, String what) {
		// A name can have a line break in it, which could otherwise look like a line of its own.
		log.info("{} {} {}", name(), did, what.replaceAll("\\p{Cntrl}", "?"));
	}
}
