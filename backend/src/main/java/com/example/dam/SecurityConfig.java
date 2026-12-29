package com.example.dam;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;

import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.security.web.csrf.CsrfFilter;

/** Every request to the API needs an account, unless it is named here. */
@Configuration
@ConditionalOnWebApplication
class SecurityConfig {

	/** What someone who is not signed in needs. */
	private static final String[] OPEN = { "/api/status", "/api/session", "/api/setup" };

	@Bean
	SecurityFilterChain security(HttpSecurity http, AccountService accounts) throws Exception {
		return http
				// The page sends back a token from a cookie, which another website cannot read.
				.csrf(csrf -> csrf.spa()
						// A browser never adds a key by itself, so another website cannot use one.
						.ignoringRequestMatchers(SessionFilter::hasKey))
				// Before the check of the token, so that a refusal can tell who is not signed in at all.
				.addFilterBefore(new SessionFilter(accounts), CsrfFilter.class)
				.authorizeHttpRequests(requests -> requests
						.dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
						.requestMatchers(OPEN).permitAll()
						.requestMatchers("/api/accounts", "/api/accounts/**", "/api/permissions").hasRole("OWNER")
						.requestMatchers("/api/**").authenticated()
						// Only the page that says where the app is.
						.anyRequest().permitAll())
				.exceptionHandling(handling -> handling
						.authenticationEntryPoint((request, response, exception) -> notSignedIn(request, response))
						.accessDeniedHandler(SecurityConfig::denied))
				.logout(AbstractHttpConfigurer::disable)
				.requestCache(AbstractHttpConfigurer::disable)
				.build();
	}

	private static void denied(HttpServletRequest request, HttpServletResponse response,
			AccessDeniedException exception) throws IOException {
		if (!(exception instanceof CsrfException)) {
			refuse(response, HttpStatus.FORBIDDEN, "Only an owner can do this");
		}
		else if (Who.name() == null && !List.of(OPEN).contains(request.getRequestURI())) {
			notSignedIn(request, response);
		}
		else {
			refuse(response, HttpStatus.FORBIDDEN, "This page is out of date. Reload it and try again");
		}
	}

	private static void notSignedIn(HttpServletRequest request, HttpServletResponse response) throws IOException {
		refuse(response, HttpStatus.UNAUTHORIZED,
				SessionFilter.hasKey(request) ? "The key is not valid" : "Sign in first");
	}

	/** In the same form as every other error. The detail is always one of the texts above. */
	private static void refuse(HttpServletResponse response, HttpStatus status, String detail) throws IOException {
		response.setStatus(status.value());
		response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
		response.setCharacterEncoding(StandardCharsets.UTF_8);
		response.getWriter().write("{\"detail\":\"%s\",\"status\":%d,\"title\":\"%s\"}".formatted(detail,
				status.value(), status.getReasonPhrase()));
	}
}
