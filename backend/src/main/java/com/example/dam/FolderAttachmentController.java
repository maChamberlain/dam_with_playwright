package com.example.dam;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;

import javax.jcr.RepositoryException;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** As {@link AttachmentController}, for what is attached to a folder. */
@RestController
@RequestMapping("/api/folders/attachments")
class FolderAttachmentController {

	private final AttachmentService attachments;

	FolderAttachmentController(AttachmentService attachments) {
		this.attachments = attachments;
	}

	@GetMapping
	List<Attachment> list(@RequestParam String path) throws RepositoryException {
		return attachments.list(AttachmentService.folder(path));
	}

	@GetMapping("/content")
	ResponseEntity<byte[]> content(@RequestParam String path, @RequestParam String name) throws RepositoryException {
		return AttachmentController.asText(name, attachments.read(AttachmentService.folder(path), name));
	}

	/** Returns everything attached to the folder. */
	@PutMapping
	List<Attachment> save(@RequestParam String path, @RequestParam String name,
			@RequestHeader(name = HttpHeaders.IF_NONE_MATCH, required = false) String ifNoneMatch, InputStream body)
			throws RepositoryException, IOException {
		attachments.save(AttachmentService.folder(path), name, AttachmentController.limited(body),
				"*".equals(ifNoneMatch));
		Who.log("saved the attachment", name + " on " + path);
		return attachments.list(AttachmentService.folder(path));
	}

	@DeleteMapping
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@RequestParam String path, @RequestParam String name) throws RepositoryException {
		attachments.delete(AttachmentService.folder(path), name);
		Who.log("deleted the attachment", name + " on " + path);
	}
}
