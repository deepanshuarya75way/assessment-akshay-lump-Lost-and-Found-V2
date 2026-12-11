import sys
import os
import glob
import numpy as np

# Hide TensorFlow warnings
os.environ["TF_CPP_MIN_LOG_LEVEL"] = "3"

from tensorflow.keras.applications.resnet50 import ResNet50, preprocess_input
from tensorflow.keras.preprocessing import image

# Configuration
UPLOAD_FOLDER = "uploads"
IMAGE_SIZE = (224, 224)
SIMILARITY_THRESHOLD = 0.60
TOP_RESULTS = 3

# Create uploads directory if it doesn't exist
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

# Load ResNet50 model
model = ResNet50(
    weights="imagenet",
    include_top=False,
    pooling="avg"
)


def get_fingerprint(img_path):
    """Generate an image fingerprint using ResNet50."""

    try:
        if not os.path.isfile(img_path):
            print(f"ERROR: Image not found: {img_path}", file=sys.stderr)
            return None

        # Load and resize image
        img = image.load_img(
            img_path,
            target_size=IMAGE_SIZE,
            color_mode="grayscale"
        )

        # Convert grayscale image back to RGB
        img = img.convert("RGB")

        # Convert image to numerical array
        img_data = image.img_to_array(img)

        # Add batch dimension
        img_data = np.expand_dims(img_data, axis=0)

        # Apply ResNet50 preprocessing
        img_data = preprocess_input(img_data)

        # Generate fingerprint
        vector = model.predict(img_data, verbose=0)[0]

        # Validate fingerprint
        if not np.all(np.isfinite(vector)):
            return None

        return vector.astype(np.float32)

    except Exception as e:
        print(f"ERROR generating fingerprint: {e}", file=sys.stderr)
        return None


def save_found_item(img_path):
    """Generate and save an image fingerprint."""

    vector = get_fingerprint(img_path)

    if vector is None:
        print("ERROR: Could not generate fingerprint")
        return

    try:
        # Save fingerprint alongside the image
        save_path = img_path + ".npy"

        np.save(save_path, vector)

        print("DONE_SAVING")

    except Exception as e:
        print(f"ERROR saving fingerprint: {e}", file=sys.stderr)


def search_lost_item(lost_img_path):
    """Search for similar images using cosine similarity."""

    lost_vector = get_fingerprint(lost_img_path)

    if lost_vector is None:
        print("MATCHES:")
        return

    try:
        saved_files = glob.glob(
            os.path.join(UPLOAD_FOLDER, "*.npy")
        )

        results = []

        lost_norm = np.linalg.norm(lost_vector)

        if lost_norm == 0:
            print("MATCHES:")
            return

        for file_path in saved_files:

            try:
                # Load saved fingerprint safely
                found_vector = np.load(
                    file_path,
                    allow_pickle=False
                )

                # Validate vector dimensions
                if found_vector.shape != lost_vector.shape:
                    continue

                # Prevent invalid numerical values
                if not np.all(np.isfinite(found_vector)):
                    continue

                found_norm = np.linalg.norm(found_vector)

                if found_norm == 0:
                    continue

                # Calculate cosine similarity
                similarity = float(
                    np.dot(lost_vector, found_vector)
                    / (lost_norm * found_norm)
                )

                # Check similarity threshold
                if similarity >= SIMILARITY_THRESHOLD:

                    # Get original image filename
                    original_img = os.path.basename(
                        file_path[:-4]
                    )

                    results.append(
                        (similarity, original_img)
                    )

            except (OSError, ValueError) as e:
                print(
                    f"WARNING: Skipping {file_path}: {e}",
                    file=sys.stderr
                )
                continue

        # Sort by highest similarity
        results.sort(
            key=lambda x: x[0],
            reverse=True
        )

        # Get top 3 matches
        top_results = results[:TOP_RESULTS]

        # Extract filenames
        match_names = [
            match[1] for match in top_results
        ]

        # Return results to Node.js
        print("MATCHES:" + ",".join(match_names))

    except Exception as e:
        print(f"ERROR searching images: {e}", file=sys.stderr)
        print("MATCHES:")


if __name__ == "__main__":

    # Validate command-line arguments
    if len(sys.argv) != 3:
        print(
            "ERROR: Usage: python script.py <save|search> <image_path>",
            file=sys.stderr
        )
        sys.exit(1)

    action = sys.argv[1].lower()
    img_path = sys.argv[2]

    if action == "save":
        save_found_item(img_path)

    elif action == "search":
        search_lost_item(img_path)

    else:
        print(
            "ERROR: Invalid action. Use 'save' or 'search'.",
            file=sys.stderr
        )
        sys.exit(1)
