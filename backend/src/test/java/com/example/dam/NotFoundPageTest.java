package com.example.dam;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import static org.assertj.core.api.Assertions.assertThat;

/** MockMvc does not render error pages, so this needs a real server. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class NotFoundPageTest {

	@LocalServerPort
	int port;

	@Test
	void pointsABrowserToTheApp() throws Exception {
		var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/"))
				.header("Accept", "text/html")
				.build();

		try (var client = HttpClient.newHttpClient()) {
			var response = client.send(request, HttpResponse.BodyHandlers.ofString());

			assertThat(response.statusCode()).isEqualTo(404);
			assertThat(response.body()).contains("Page not found", "href=\"http://localhost:5173\"");
		}
	}
}
