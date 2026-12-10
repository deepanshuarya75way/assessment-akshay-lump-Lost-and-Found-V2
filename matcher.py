import sys
import os
import glob
import numpy as np
# Hide TensorFlow warnings
os.environ['TF_CPP_MIN_LOG_LEVEL'] = '3' 
from tensorflow.keras.applications.resnet50 import ResNet50, preprocess_input
from tensorflow.keras.preprocessing import image

# Load the AI model
model = ResNet50(weights='imagenet', include_top=False, pooling='avg')

def get_fingerprint(img_path):
    try:
        # Load the image
        img = image.load_img(img_path, target_size=(224, 224))
        
        #  Convert to Black & White, then back to RGB format
        # ResNet50 requires 3 color channels to do its math, even if they are all grey
        img = img.convert('L').convert('RGB')
        
        # Process normally
        img_data = image.img_to_array(img)
        img_data = np.expand_dims(img_data, axis=0)
        img_data = preprocess_input(img_data)
        
        return model.predict(img_data, verbose=0)[0]
    except Exception as e:
        return None
def save_found_item(img_path):
    vector = get_fingerprint(img_path)
    if vector is not None:
        # Save the math data in a special .npy file
        np.save(img_path + '.npy', vector)
        print("DONE_SAVING")

def search_lost_item(lost_img_path):
    lost_vector = get_fingerprint(lost_img_path)
    saved_files = glob.glob('uploads/*.npy')
    
    results = []
    for file_path in saved_files:
        found_vector = np.load(file_path)
        
        # Calculate Cosine Similarity Higher score = better match
        similarity = np.dot(lost_vector, found_vector) / (np.linalg.norm(lost_vector) * np.linalg.norm(found_vector))
        
        # only accept matches if the similarity score is 60% or higher
        if similarity >= 0.60:
            # Get the original image name
            original_img = file_path.replace('.npy', '').replace('\\', '/').replace('uploads/', '')
            results.append((similarity, original_img))
    
    # sort and get Top 3
    results.sort(reverse=True, key=lambda x: x[0])
    top_3 = results[:3]
    
    # send the final list of filenames back to Node.js
    match_names = [match[1] for match in top_3]
    print("MATCHES:" + ",".join(match_names))

if __name__ == "__main__":
    action = sys.argv[1]   # save or search
    img_path = sys.argv[2] 
    
    if action == "save":
        save_found_item(img_path)
    elif action == "search":
        search_lost_item(img_path)