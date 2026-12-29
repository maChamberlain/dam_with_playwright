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

import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Finds out who sent a request. The account is read from the store each time, so that removing it, or changing
 * its role or password, counts at once.
 */
class SessionFilter extends OncePerRequestFilter {

	private static final String ATTRIBUTE = SignedIn.class.getName();

	private final AccountService accounts;

	SessionFilter(AccountService accounts) {
		this.accounts = accounts;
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
		if (session != null && session.getAttribute(ATTRIBUTE) instanceof SignedIn signedIn) {
			current(signedIn).ifPresent(SessionFilter::use);
		}
		chain.doFilter(request, response);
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
