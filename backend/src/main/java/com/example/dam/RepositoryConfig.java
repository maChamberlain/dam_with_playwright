package com.example.dam;

import java.io.File;
import java.io.IOException;

import javax.jcr.Repository;

import org.apache.jackrabbit.api.JackrabbitRepository;
import org.apache.jackrabbit.core.data.DataStoreException;
import org.apache.jackrabbit.oak.Oak;
import org.apache.jackrabbit.oak.jcr.Jcr;
import org.apache.jackrabbit.oak.plugins.blob.datastore.DataStoreBlobStore;
import org.apache.jackrabbit.oak.plugins.blob.datastore.OakFileDataStore;
import org.apache.jackrabbit.oak.segment.SegmentNodeStoreBuilders;
import org.apache.jackrabbit.oak.segment.file.FileStore;
import org.apache.jackrabbit.oak.segment.file.FileStoreBuilder;
import org.apache.jackrabbit.oak.segment.file.InvalidFileStoreVersionException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
class RepositoryConfig {

	/** Closing this shuts down the repository first, then the stores under it. */
	record Storage(Repository repository, AutoCloseable stores) implements AutoCloseable {
		@Override
		public void close() throws Exception {
			((JackrabbitRepository) repository).shutdown();
			stores.close();
		}
	}

	/** An empty directory setting keeps everything in memory, which the tests use. */
	@Bean
	Storage storage(@Value("${dam.repository.dir:}") String directory)
			throws IOException, InvalidFileStoreVersionException, DataStoreException {
		if (directory.isBlank()) {
			return new Storage(new Jcr(new Oak()).createRepository(), () -> {
			});
		}
		File root = new File(directory).getAbsoluteFile();

		OakFileDataStore binaries = new OakFileDataStore();
		binaries.setPath(new File(root, "binaries").getPath());
		binaries.init(root.getPath());

		FileStore segments = FileStoreBuilder.fileStoreBuilder(new File(root, "segments"))
				.withBlobStore(new DataStoreBlobStore(binaries))
				// Memory mapped files stay locked on Windows after the store is closed.
				.withMemoryMapping(false)
				.build();

		Repository repository = new Jcr(new Oak(SegmentNodeStoreBuilders.builder(segments).build()))
				.createRepository();
		return new Storage(repository, () -> {
			segments.close();
			binaries.close();
		});
	}

	@Bean(destroyMethod = "")
	Repository repository(Storage storage) {
		return storage.repository();
	}
}
