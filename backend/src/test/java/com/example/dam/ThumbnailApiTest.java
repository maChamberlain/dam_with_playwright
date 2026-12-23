package com.example.dam;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.Duration;
import java.util.UUID;

import javax.imageio.ImageIO;

import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.http.MediaType;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.params.ParameterizedTest;
import java.util.zip.CRC32;
import java.nio.charset.StandardCharsets;
import java.nio.ByteBuffer;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class ThumbnailApiTest {

	@Autowired
	MockMvc mockMvc;

	private final String name = "image-" + UUID.randomUUID() + ".png";

	private static byte[] png(int width, int height) throws IOException {
		var bytes = new ByteArrayOutputStream();
		ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "png", bytes);
		return bytes.toByteArray();
	}

	private ResultActions upload(String folder, String fileName, String type, byte[] data) throws Exception {
		var file = new MockMultipartFile("file", fileName, type, data);
		return mockMvc.perform(multipart("/api/assets").file(file).param("folder", folder))
				.andExpect(status().isCreated());
	}

	private void upload(String fileName, String type, byte[] data) throws Exception {
		upload("/", fileName, type, data);
	}

	/** Uploads into a new folder, so the listing holds only this file. */
	private String uploadAlone(String type, byte[] data) throws Exception {
		String folder = "f-" + UUID.randomUUID();
		mockMvc.perform(post("/api/folders").contentType(MediaType.APPLICATION_JSON)
				.content("{\"parent\": \"/\", \"name\": \"%s\"}".formatted(folder)))
				.andExpect(status().isCreated());
		upload("/" + folder, name, type, data)
				.andExpect(jsonPath("$.thumbnail").value(type.startsWith("image/") ? "pending" : "none"));
		return "/" + folder;
	}

	private void awaitThumbnailStatus(String folder, String expected) {
		await().atMost(Duration.ofSeconds(10))
				.untilAsserted(() -> mockMvc.perform(get("/api/assets").param("folder", folder))
						.andExpect(jsonPath("$.items[0].thumbnail").value(expected)));
	}

	private void expectNoThumbnail(String path) throws Exception {
		mockMvc.perform(get("/api/assets/thumbnail").param("path", path)).andExpect(status().isNotFound());
	}

	@Test
	void reportsWhenTheThumbnailIsReady() throws Exception {
		awaitThumbnailStatus(uploadAlone("image/png", png(10, 10)), "ready");
	}

	@Test
	void makesNoThumbnailForOtherFiles() throws Exception {
		String folder = uploadAlone("text/plain", "hello".getBytes(StandardCharsets.UTF_8));

		awaitThumbnailStatus(folder, "none");
		expectNoThumbnail(folder + "/" + name);
	}

	@Test
	void marksAFileThatIsNotReallyAnImageAsFailed() throws Exception {
		String folder = uploadAlone("image/png", "not a png".getBytes(StandardCharsets.UTF_8));

		awaitThumbnailStatus(folder, "failed");
		expectNoThumbnail(folder + "/" + name);
	}

	@Test
	void doesNotDecodeAnImageWithTooManyPixels() throws Exception {
		// A tiny file that claims to be 100,000 pixels square would need 40 GB to decode.
		byte[] data = png(1, 1);
		var header = ByteBuffer.wrap(data);
		header.putInt(16, 100_000).putInt(20, 100_000);
		var checksum = new CRC32();
		checksum.update(data, 12, 17);
		header.putInt(29, (int) checksum.getValue());

		awaitThumbnailStatus(uploadAlone("image/png", data), "failed");
	}

	@ParameterizedTest
	@ValueSource(strings = {"missing.png", "/missing.png", "/a/../../b.png", "/"})
	void refusesThumbnailPathsThatAreNotFiles(String path) throws Exception {
		mockMvc.perform(get("/api/assets/thumbnail").param("path", path))
				.andExpect(status().is4xxClientError());
	}

	@Test
	void makesASmallerCopyOfAnUploadedPng() throws Exception {
		upload(name, "image/png", png(800, 400));

		await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> {
			byte[] thumbnail = mockMvc.perform(get("/api/assets/thumbnail").param("path", "/" + name))
					.andExpect(status().isOk())
					.andExpect(content().contentType("image/png"))
					.andReturn().getResponse().getContentAsByteArray();
			var image = ImageIO.read(new ByteArrayInputStream(thumbnail));
			assertThat(image.getWidth()).isEqualTo(200);
			assertThat(image.getHeight()).isEqualTo(100);
		});
	}
}
