package com.example.dam;

import java.io.IOException;
import java.io.InputStream;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;

/** Works out what a file really is, because the type sent with an upload cannot be trusted. */
final class AssetContent {

	/** Images that a browser can show without running anything in them. */
	private static final Map<String, String> VIEWABLE = Map.of("png", "image/png", "jpeg", "image/jpeg",
			"gif", "image/gif", "bmp", "image/bmp");

	private AssetContent() {
	}

	/** The type of an image that is safe to show, going by the start of its bytes. */
	static Optional<String> viewableType(InputStream stream) throws IOException {
		try (ImageInputStream input = ImageIO.createImageInputStream(stream)) {
			Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
			while (readers.hasNext()) {
				String type = VIEWABLE.get(readers.next().getFormatName().toLowerCase(Locale.ROOT));
				if (type != null) {
					return Optional.of(type);
				}
			}
			return Optional.empty();
		}
	}
}
