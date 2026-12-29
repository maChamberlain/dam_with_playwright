package com.example.dam;

import java.io.IOException;
import java.util.List;
import java.util.Optional;

import javax.jcr.RepositoryException;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;

import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Finds out who sent a request: an agent by the key in the request, and everyone else by their session. The account is read from the store each time, so that removing it, or changing
 * its role, password or key, counts at once.
 */
class SessionFilter extends OncePerRequestFilter {

	private static final String ATTRIBUTE = SignedIn.class.getName();

	private static final String BEARER = "Bearer";

	private final AccountService accounts;

	SessionFilter(AccountService accounts) {
		this.accounts = accounts;
	}

	/**
	 * Whether a request comes with a key. Then only the key counts, right or wrong, and never a session. The check
	 * of the token relies on this, as it is left out for these.
	 */
	static boolean hasKey(HttpServletRequest request) {
		String header = request.getHeader(HttpHeaders.AUTHORIZATION);
		return header != null && header.regionMatches(true, 0, BEARER, 0, BEARER.length());
	}

	/** Starts a session under a new id, so that one known from before is worth nothing. */
	static void begin(HttpServletRequest request, SignedIn signedIn) {
		request.getSession();
		request.changeSessionId();
		request.getSession().setAttribute(ATTRIBUTE, signedIn);
	}

	static void end(HttpServletRequest request) {
		HttpSession session = request.getSession(false);
		if (session != null) {
			session.invalidate();
		}
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		HttpSession session = request.getSession(false);
		if (hasKey(request)) {
			byKey(request.getHeader(HttpHeaders.AUTHORIZATION).substring(BEARER.length()).strip())
					.ifPresent(SessionFilter::use);
		}
		else if (session != null && session.getAttribute(ATTRIBUTE) instanceof SignedIn signedIn) {
			current(signedIn).ifPresent(SessionFilter::use);
		}
		chain.doFilter(request, response);
	}

	private Optional<Account> byKey(String key) throws ServletException {
		try {
			return accounts.byKey(key);
		}
		catch (RepositoryException exception) {
			throw new ServletException(exception);
		}
	}

	private Optional<Account> current(SignedIn signedIn) throws ServletException {
		try {
			return accounts.current(signedIn);
		}
		catch (RepositoryException exception) {
			throw new ServletException(exception);
		}
	}

	private static void use(Account account) {
		var context = SecurityContextHolder.createEmptyContext();
		context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(account, null,
				List.of(new SimpleGrantedAuthority("ROLE_" + account.role()))));
		SecurityContextHolder.setContext(context);
	}
}
