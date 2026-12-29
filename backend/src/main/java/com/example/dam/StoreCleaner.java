package com.example.dam;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.apache.jackrabbit.oak.plugins.blob.MarkSweepGarbageCollector;
import org.apache.jackrabbit.oak.plugins.blob.datastore.SharedDataStoreUtils.SharedStoreRecordType;
import org.apache.jackrabbit.oak.segment.SegmentBlobReferenceRetriever;
import org.apache.jackrabbit.oak.segment.SegmentNodeStoreBuilders;
import org.apache.jackrabbit.oak.segment.compaction.SegmentGCOptions;
import org.apache.jackrabbit.oak.segment.file.FileStore;
import org.apache.jackrabbit.oak.spi.cluster.ClusterRepositoryInfo;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.util.FileSystemUtils;

/**
 * Gives back the space of what was replaced or deleted for good, which Oak otherwise keeps. It is for a
 * store that nothing else has open, so before the server starts to use it.
 */
class StoreCleaner {

	private static final Duration INTERVAL = Duration.ofDays(1);

	private static final int BATCH = 2048;

	private static final Logger log = LoggerFactory.getLogger(StoreCleaner.class);

	private final File root;

	private final Path last;

	StoreCleaner(File root) {
		this.root = root;
		this.last = root.toPath().resolve("last-clean-up.txt");
	}

	/** Cleans the store, unless it is new or was cleaned less than a day ago. A failure is only logged. */
	void cleanIfDue() {
		if (!new File(root, "segments").exists() || !isDue()) {
			return;
		}
		Instant started = Instant.now();
		try {
			long before = used();
			clean();
			// Opening it once more lets go of what compacting left.
			Stores.open(root, SegmentGCOptions.defaultGCOptions()).close();
			Files.writeString(last, started.toString());
			log.info("Cleaned the store: {} KB became {} KB in {} ms", before / 1024, used() / 1024,
					Duration.between(started, Instant.now()).toMillis());
		}
		// Cleaning can wait, so it never stops the server from starting.
		catch (Exception exception) {
			log.warn("Could not clean the store. It will be tried again at the next start", exception);
		}
	}

	private boolean isDue() {
		try {
			return !Files.exists(last)
					|| Instant.parse(Files.readString(last).strip()).plus(INTERVAL).isBefore(Instant.now());
		}
		catch (IOException | DateTimeParseException exception) {
			return true;
		}
	}

	private void clean() throws Exception {
		try (Stores stores = Stores.open(root, SegmentGCOptions.defaultGCOptions().setOffline())) {
			// Old revisions still refer to old binaries, so without this none would be removed.
			if (!compact(stores.segments())) {
				throw new IOException("The nodes could not be compacted");
			}
			stores.segments().cleanup();
			removeUnusedBinaries(stores);
		}
	}

	boolean compact(FileStore segments) {
		return segments.compactFull();
	}

	private void removeUnusedBinaries(Stores stores) throws Exception {
		String id = ClusterRepositoryInfo.getOrCreateId(SegmentNodeStoreBuilders.builder(stores.segments()).build());
		// Oak only removes binaries once it knows every repository that uses them.
		String record = SharedStoreRecordType.REPOSITORY.getNameFromId(id);
		if (!stores.blobs().metadataRecordExists(record)) {
			stores.blobs().addMetadataRecord(new ByteArrayInputStream(new byte[0]), record);
		}
		Path work = Files.createTempDirectory("dam-clean-up");
		try (ExecutorService worker = Executors.newSingleThreadExecutor()) {
			// No minimum age: that protects uploads in progress, and there are none yet.
			new MarkSweepGarbageCollector(new SegmentBlobReferenceRetriever(stores.segments()), stores.blobs(), worker,
					work.toString(), BATCH, 0, id).collectGarbage(false);
		}
		finally {
			FileSystemUtils.deleteRecursively(work);
		}
	}

	private long used() throws IOException {
		try (var files = Files.walk(root.toPath())) {
			return files.filter(Files::isRegularFile).mapToLong(file -> file.toFile().length()).sum();
		}
	}
}
