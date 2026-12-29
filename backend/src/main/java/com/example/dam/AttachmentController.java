package com.example.dam;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

import javax.jcr.RepositoryException;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/assets/attachments")
class AttachmentController {

	private final AttachmentService attachments;

	private final AssetService assets;

	AttachmentController(AttachmentService attachments, AssetService assets) {
		this.attachments = attachments;
		this.assets = assets;
	}

	@GetMapping
	List<Attachment> list(@RequestParam String path) throws RepositoryException {
		return attachments.list(AttachmentService.file(path));
	}

	/** The text itself, exactly as it was saved. */
	@GetMapping("/content")
	ResponseEntity<byte[]> content(@RequestParam String path, @RequestParam String name) throws RepositoryException {
		return asText(name, attachments.read(AttachmentService.file(path), name));
	}

	/**
	 * Everything that counts for a file: what is attached to the folders it is in, from the top down, and
	 * then to the file itself.
	 */
	@GetMapping("/applying")
	List<Applying> applying(@RequestParam String path, @RequestParam(defaultValue = "false") boolean text)
			throws RepositoryException {
		return attachments.applying(path, text);
	}

	static ResponseEntity<byte[]> asText(String name, String text) {
		return ResponseEntity.ok()
				.contentType(new MediaType(MediaType.parseMediaType(Attachment.typeOf(name)), StandardCharsets.UTF_8))
				.header("X-Content-Type-Options", "nosniff")
				.body(text.getBytes(StandardCharsets.UTF_8));
	}

	/** Saves the body as the text. With "If-None-Match: *" an attachment that exists is left alone. */
	@PutMapping
	Asset save(@RequestParam String path, @RequestParam String name,
			@RequestHeader(name = HttpHeaders.IF_NONE_MATCH, required = false) String ifNoneMatch, InputStream body)
			throws RepositoryException, IOException {
		attachments.save(AttachmentService.file(path), name, limited(body), "*".equals(ifNoneMatch));
		Who.log("saved the attachment", name + " on " + path);
		return assets.get(path);
	}

	/** One byte more than allowed is enough to refuse it, without reading the rest. */
	static byte[] limited(InputStream body) throws IOException {
		return body.readNBytes(AttachmentService.MAX_BYTES + 1);
	}

	@DeleteMapping
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@RequestParam String path, @RequestParam String name) throws RepositoryException {
		attachments.delete(AttachmentService.file(path), name);
		Who.log("deleted the attachment", name + " on " + path);
	}
}
