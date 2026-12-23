package com.example.dam;

import java.io.IOException;
import java.io.InputStream;
import java.util.Objects;

import javax.jcr.Binary;
import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
class AssetService {

	private final DamContent content;

	AssetService(DamContent content) {
		this.content = content;
	}

	Asset upload(String folder, MultipartFile file) throws RepositoryException, IOException {
		String name = file.getOriginalFilename();
		DamContent.requireValidName("file", name);
		String mimeType = Objects.requireNonNullElse(file.getContentType(), MediaType.APPLICATION_OCTET_STREAM_VALUE);
		return content.<Asset, IOException>inSession(session -> {
			// Stored before taking the lock, so a large upload does not hold up other writes.
			Binary binary;
			try (InputStream stream = file.getInputStream()) {
				binary = session.getValueFactory().createBinary(stream);
			}
			Node node = content.addChild(session, folder, name, parent -> {
				Node added = parent.addNode(name, "nt:file");
				Node resource = added.addNode("jcr:content", "nt:resource");
				resource.setProperty("jcr:data", binary);
				resource.setProperty("jcr:mimeType", mimeType);
				return added;
			});
			return new Asset(name, DamContent.relativePath(node), mimeType, binary.getSize());
		});
	}
}
