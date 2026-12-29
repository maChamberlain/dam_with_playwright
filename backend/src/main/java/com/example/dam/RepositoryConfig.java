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
import org.apache.jackrabbit.oak.plugins.index.lucene.LuceneIndexEditorProvider;
import org.apache.jackrabbit.oak.plugins.index.lucene.LuceneIndexProvider;
import org.apache.jackrabbit.oak.segment.SegmentNodeStoreBuilders;
import org.apache.jackrabbit.oak.segment.file.FileStore;
import org.apache.jackrabbit.oak.segment.file.FileStoreBuilder;
import org.apache.jackrabbit.oak.segment.file.InvalidFileStoreVersionException;
import org.apache.jackrabbit.oak.spi.commit.Observer;
import org.apache.jackrabbit.oak.spi.query.QueryIndexProvider;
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
		LuceneIndexProvider index = new LuceneIndexProvider();
		if (directory.isBlank()) {
			return new Storage(create(new Oak(), index), index::close);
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

		Repository repository = create(new Oak(SegmentNodeStoreBuilders.builder(segments).build()), index);
		return new Storage(repository, () -> {
			index.close();
			segments.close();
			binaries.close();
		});
	}

	/** The index provider also observes changes, so that a search sees the latest ones. */
	private static Repository create(Oak oak, LuceneIndexProvider index) {
		return new Jcr(oak).with((QueryIndexProvider) index)
				.with((Observer) index)
				.with(new LuceneIndexEditorProvider())
				.createRepository();
	}

	@Bean(destroyMethod = "")
	Repository repository(Storage storage) {
		return storage.repository();
	}
}
