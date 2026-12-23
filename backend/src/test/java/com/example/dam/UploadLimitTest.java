package com.example.dam;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

import static org.assertj.core.api.Assertions.assertThat;

/** MockMvc skips the servlet container's size limits, so this needs a real server. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
		properties = "spring.servlet.multipart.max-file-size=1KB")
class UploadLimitTest {

	@LocalServerPort
	int port;

	@Test
	void rejectsAFileOverTheLimit() throws Exception {
		String body = """
				--boundary\r
				Content-Disposition: form-data; name="folder"\r
				\r
				/\r
				--boundary\r
				Content-Disposition: form-data; name="file"; filename="big.txt"\r
				Content-Type: text/plain\r
				\r
				%s\r
				--boundary--\r
				""".formatted("x".repeat(2000));
		var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/assets"))
				.header("Content-Type", "multipart/form-data; boundary=boundary")
				.POST(HttpRequest.BodyPublishers.ofString(body))
				.build();

		try (var client = HttpClient.newHttpClient()) {
			var response = client.send(request, HttpResponse.BodyHandlers.ofString());

			assertThat(response.statusCode()).isEqualTo(413);
			assertThat(response.body()).contains("\"detail\":\"The file is larger than the upload limit of 1 KB\"");
		}
	}
}
