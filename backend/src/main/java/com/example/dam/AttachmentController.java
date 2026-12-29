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
		return attachments.list(path);
	}

	/** The text itself, exactly as it was saved. */
	@GetMapping("/content")
	ResponseEntity<byte[]> content(@RequestParam String path, @RequestParam String name) throws RepositoryException {
		String text = attachments.read(path, name);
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
		// One byte more than allowed is enough to refuse it, without reading the rest.
		attachments.save(path, name, body.readNBytes(AttachmentService.MAX_BYTES + 1), "*".equals(ifNoneMatch));
		return assets.get(path);
	}

	@DeleteMapping
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@RequestParam String path, @RequestParam String name) throws RepositoryException {
		attachments.delete(path, name);
	}
}
