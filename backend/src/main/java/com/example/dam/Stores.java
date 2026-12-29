package com.example.dam;

import java.io.File;
import java.io.IOException;

import org.apache.jackrabbit.core.data.DataStoreException;
import org.apache.jackrabbit.oak.plugins.blob.datastore.DataStoreBlobStore;
import org.apache.jackrabbit.oak.plugins.blob.datastore.OakFileDataStore;
import org.apache.jackrabbit.oak.segment.compaction.SegmentGCOptions;
import org.apache.jackrabbit.oak.segment.file.FileStore;
import org.apache.jackrabbit.oak.segment.file.FileStoreBuilder;
import org.apache.jackrabbit.oak.segment.file.InvalidFileStoreVersionException;

/** What is on disk: the nodes, and the binaries they refer to. Only one server can have it open. */
record Stores(FileStore segments, OakFileDataStore binaries, DataStoreBlobStore blobs) implements AutoCloseable {

	static Stores open(File root, SegmentGCOptions options)
			throws IOException, InvalidFileStoreVersionException, DataStoreException {
		OakFileDataStore binaries = new OakFileDataStore();
		binaries.setPath(new File(root, "binaries").getPath());
		binaries.init(root.getPath());

		DataStoreBlobStore blobs = new DataStoreBlobStore(binaries);
		FileStore segments = FileStoreBuilder.fileStoreBuilder(new File(root, "segments"))
				.withBlobStore(blobs)
				.withGCOptions(options)
				// Memory mapped files stay locked on Windows after the store is closed.
				.withMemoryMapping(false)
				.build();
		return new Stores(segments, binaries, blobs);
	}

	@Override
	public void close() throws DataStoreException {
		segments.close();
		binaries.close();
	}
}
