// Handle Found Item

// Handle Found Item
document.getElementById('found-form').addEventListener('submit', async function(event) {
    event.preventDefault();

    const fileInput = document.getElementById('found-image');

    if (fileInput.files.length > 0) {
        const formData = new FormData();

        formData.append('found-image', fileInput.files[0]);
        formData.append('finderName', document.getElementById('finder-name').value);
        formData.append('phone', document.getElementById('finder-phone').value);
        formData.append('location', document.getElementById('found-location').value);

        try {
            const response = await fetch('/upload-found', {
                method: 'POST',
                body: formData
            });

            const data = await response.json();

            console.log("Server response:", data);
            console.log("Duplicate status:", data.duplicate);

            if (data.duplicate === true) {
                alert('Image already present in database!');
                return;
            }           

            // Check for other errors
            if (!response.ok) {
                alert(data.message || 'Upload failed!');
                return;
            }

            // Successful upload
            alert('Success! Item added to the Database and ML system.');

            // Clear the form
            document.getElementById('found-form').reset();

        } catch (error) {
            console.error('Error uploading:', error);
            alert('Something went wrong while uploading.');
        }
    } else {
        alert('Please select an image first.');
    }
});

// handle Lost Item (Search)
document.getElementById('lost-form').addEventListener('submit', async function(event) {
    event.preventDefault();
    const fileInput = document.getElementById('lost-image');
    const resultsContainer = document.getElementById('results-container');
    
    if (fileInput.files.length > 0) {
        // show a loading message
        resultsContainer.innerHTML = "<h3>Running AI Matcher... Please wait...</h3>";
        
        const formData = new FormData();
        formData.append('lost-image', fileInput.files[0]);

        try {
            const response = await fetch('/upload-lost', {
                method: 'POST',
                body: formData
            });
            const data = await response.json();
            
            resultsContainer.innerHTML = "<h3>Top Matches:</h3>";

            // loop through the database results and build the UI cards
            if (data.matches && data.matches.length > 0) {
                data.matches.forEach(item => {
                    const matchCard = document.createElement('div');
                    matchCard.style.border = "1px solid #ccc";
                    matchCard.style.padding = "15px";
                    matchCard.style.marginTop = "15px";
                    matchCard.style.borderRadius = "8px";
                    matchCard.style.backgroundColor = "#fff";
                    matchCard.style.boxShadow = "0 4px 8px rgba(0,0,0,0.1)";

                    // draw the image andthe contact info
                    matchCard.innerHTML = `
                        <img src="/uploads/${item.imageName}" style="width: 200px; border-radius: 8px;"><br>
                        <h4 style="margin-top: 10px; color: #1a73e8;">Match Found!</h4>
                        <p><strong>Found by:</strong> ${item.finderName || 'Unknown'}</p>
                        <p><strong>Phone:</strong> ${item.phone || 'Unknown'}</p>
                        <p><strong>Location Found:</strong> ${item.location || 'Unknown'}</p>
                    `;
                    
                    resultsContainer.appendChild(matchCard);
                });
            } else {
                resultsContainer.innerHTML = "<h3>No matches found in the dataset.</h3>";
            }

        } catch (error) {
            console.error("Error searching:", error);
            resultsContainer.innerHTML = "<h3 style='color:red;'>Error running search.</h3>";
        }
    }
});