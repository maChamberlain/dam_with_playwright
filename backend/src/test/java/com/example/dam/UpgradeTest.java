package com.example.dam;

import java.io.InputStreamReader;

import javax.jcr.Session;
import javax.jcr.SimpleCredentials;

import org.apache.jackrabbit.commons.JcrUtils;
import org.apache.jackrabbit.commons.cnd.CndImporter;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import static org.assertj.core.api.Assertions.assertThat;

/** A store made by an earlier version of the app. */
class UpgradeTest {

	@Test
	void aStoreFromBeforeAttachmentsCanHaveThem() throws Exception {
		try (var storage = new RepositoryConfig().storage("", true)) {
			Session session = storage.repository().login(new SimpleCredentials("admin", "admin".toCharArray()));
			try (var types = new InputStreamReader(new ClassPathResource("dam.cnd").getInputStream())) {
				CndImporter.registerNodeTypes(types, session);
				JcrUtils.getOrCreateByPath("/content/dam", "nt:folder", session);
				var file = session.getNode("/content/dam").addNode("old.txt", "nt:file");
				file.addNode("jcr:content", "nt:resource").setProperty("jcr:data", "old");
				session.save();
			}
			finally {
				session.logout();
			}

			DamContent content = new DamContent(storage.repository());
			new AttachmentService(content).save(AttachmentService.file("/old.txt"), "rules.md", "friendly".getBytes(), false);
			// Starting again changes nothing.
			new DamContent(storage.repository());

			var found = content.inSession(current -> DamContent.searchAttachments(current, "friendly").keySet());
			assertThat(found).containsExactly("/content/dam/old.txt");
		}
	}
}
