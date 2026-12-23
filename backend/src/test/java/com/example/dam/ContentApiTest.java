package com.example.dam;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

import javax.imageio.ImageIO;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class ContentApiTest {

	@Autowired
	MockMvc mockMvc;

	private final String unique = UUID.randomUUID().toString();

	private final byte[] html = "<script>alert(1)</script>".getBytes(StandardCharsets.UTF_8);

	private static byte[] image(String format) throws IOException {
		var bytes = new ByteArrayOutputStream();
		ImageIO.write(new BufferedImage(10, 10, BufferedImage.TYPE_INT_RGB), format, bytes);
		return bytes.toByteArray();
	}

	private void upload(String name, String claimedType, byte[] data) throws Exception {
		var file = new MockMultipartFile("file", name, claimedType, data);
		mockMvc.perform(multipart("/api/assets").file(file).param("folder", "/")).andExpect(status().isCreated());
	}

	private ResultActions fetch(String name, boolean view) throws Exception {
		return mockMvc.perform(get("/api/assets/content").param("path", "/" + name)
				.param("view", String.valueOf(view)));
	}

	@Test
	void downloadsTheBytesUnderTheFilesName() throws Exception {
		String name = "réport " + unique + ".txt";
		upload(name, "text/plain", html);

		mockMvc.perform(get("/api/assets/content").param("path", "/" + name))
				.andExpect(status().isOk())
				.andExpect(content().bytes(html))
				.andExpect(content().contentType("application/octet-stream"))
				.andExpect(header().longValue("Content-Length", html.length))
				.andExpect(header().string("X-Content-Type-Options", "nosniff"))
				.andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.allOf(
						org.hamcrest.Matchers.startsWith("attachment;"),
						org.hamcrest.Matchers.endsWith("filename*=UTF-8''r%C3%A9port%20" + unique + ".txt"))));
	}

	@ParameterizedTest
	@CsvSource({"png,image/png", "jpg,image/jpeg", "gif,image/gif", "bmp,image/bmp"})
	void showsARealImageInTheBrowserWithItsTrueType(String format, String type) throws Exception {
		byte[] data = image(format);
		upload(unique, "text/html", data);

		fetch(unique, true)
				.andExpect(status().isOk())
				.andExpect(content().bytes(data))
				.andExpect(content().contentType(type))
				.andExpect(header().string("Content-Disposition",
						org.hamcrest.Matchers.startsWith("inline")));
	}

	@ParameterizedTest
	@CsvSource({"text/html", "image/png", "image/svg+xml"})
	void neverShowsAnythingElseInTheBrowser(String claimedType) throws Exception {
		upload(unique, claimedType, html);

		fetch(unique, true)
				.andExpect(status().isOk())
				.andExpect(content().contentType("application/octet-stream"))
				.andExpect(header().string("Content-Disposition",
						org.hamcrest.Matchers.startsWith("attachment")));
	}

	@ParameterizedTest
	@CsvSource({"/missing.txt,404", "relative,400", "/a/../../b,400", "/,400"})
	void refusesPathsThatAreNotFiles(String path, int expected) throws Exception {
		mockMvc.perform(get("/api/assets/content").param("path", path)).andExpect(status().is(expected));
	}
}
