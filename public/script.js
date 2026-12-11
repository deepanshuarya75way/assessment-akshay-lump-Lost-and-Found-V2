
// ==========================================
// CAMPUS LOST AND FOUND
// FRONTEND JAVASCRIPT
// ==========================================

const foundForm = document.getElementById('found-form');
const lostForm = document.getElementById('lost-form');
const resultsContainer = document.getElementById('results-container');

// ==========================================
// 1. HELPER FUNCTIONS
// ==========================================

// Create safe HTML elements using textContent.

function createElement(tag, className = '', text = '') {

    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text !== undefined && text !== null) {
        element.textContent = text;
    }

    return element;

}

// Display messages safely.

function showMessage(container, message, type = 'success') {

    container.className =
        type === 'error'
            ? 'error-message'
            : 'success-message';

    container.textContent = message;

}

// ==========================================
// 2. SUBMIT FOUND ITEM
// ==========================================

foundForm.addEventListener('submit', async function(event) {

    event.preventDefault();

    const fileInput =
        document.getElementById('found-image');

    const finderName =
        document.getElementById('finder-name').value.trim();

    const phone =
        document.getElementById('finder-phone').value.trim();

    const location =
        document.getElementById('found-location').value.trim();

    const question =
        document.getElementById('verification-question').value.trim();

    const answer =
        document.getElementById('verification-answer').value.trim();

    const hint =
        document.getElementById('verification-hint').value.trim();

    const submitButton =
        document.getElementById('found-submit');

    // Validate image

    if (!fileInput.files.length) {
        alert('Please select an item image.');
        return;
    }

    // Validate required fields

    if (
        !finderName ||
        !phone ||
        !location ||
        !question ||
        !answer
    ) {
        alert('Please complete all required fields.');
        return;
    }

    if (answer.length < 2) {
        alert('Please enter a more specific verification answer.');
        return;
    }

    // Validate field lengths

    if (
        finderName.length > 100 ||
        phone.length > 30 ||
        location.length > 200 ||
        question.length > 200 ||
        answer.length > 200 ||
        hint.length > 200
    ) {
        alert('One or more fields are too long.');
        return;
    }

    const formData = new FormData();

    formData.append(
        'found-image',
        fileInput.files[0]
    );

    formData.append('finderName', finderName);
    formData.append('phone', phone);
    formData.append('location', location);

    formData.append(
        'verificationQuestion',
        question
    );

    formData.append(
        'verificationAnswer',
        answer
    );

    formData.append(
        'verificationHint',
        hint
    );

    submitButton.disabled = true;

    submitButton.textContent =
        'Saving item and generating AI fingerprint...';

    try {

        const response = await fetch('/upload-found', {
            method: 'POST',
            body: formData
        });

        const data = await response.json();

        if (!response.ok) {

            alert(
                data.message ||
                'Unable to upload found item.'
            );

            return;
        }

        alert(
            'Success! Found item saved.\n\n' +
            'Your verification question is active.\n' +
            'Your expected answer and hint remain private.'
        );

        foundForm.reset();

    } catch (error) {

        console.error('Found upload error:', error);

        alert(
            'Unable to upload item. Please check your server.'
        );

    } finally {

        submitButton.disabled = false;

        submitButton.textContent =
            'Submit Found Item';

    }

});

// ==========================================
// 3. SEARCH LOST ITEM
// ==========================================

lostForm.addEventListener('submit', async function(event) {

    event.preventDefault();

    const fileInput =
        document.getElementById('lost-image');

    const submitButton =
        document.getElementById('lost-submit');

    if (!fileInput.files.length) {

        alert('Please select your lost item image.');

        return;

    }

    resultsContainer.replaceChildren();

    resultsContainer.appendChild(
        createElement(
            'h3',
            '',
            'Running AI Matcher... Please wait.'
        )
    );

    const formData = new FormData();

    formData.append(
        'lost-image',
        fileInput.files[0]
    );

    submitButton.disabled = true;

    submitButton.textContent = 'Searching...';

    try {

        const response = await fetch('/upload-lost', {

            method: 'POST',

            body: formData

        });

        const data = await response.json();

        if (!response.ok) {

            throw new Error(
                data.message || 'Search failed.'
            );

        }

        resultsContainer.replaceChildren();

        resultsContainer.appendChild(
            createElement(
                'h3',
                '',
                'Top Matches'
            )
        );

        if (
            !Array.isArray(data.matches) ||
            data.matches.length === 0
        ) {

            resultsContainer.appendChild(
                createElement(
                    'p',
                    '',
                    'No matching items found. Try another image.'
                )
            );

            return;

        }

        data.matches.forEach((item, index) => {

            createMatchCard(item, index);

        });

    } catch (error) {

        console.error('Lost search error:', error);

        resultsContainer.replaceChildren(
            createElement(
                'p',
                'error-message',
                error.message || 'Unable to search for items.'
            )
        );

    } finally {

        submitButton.disabled = false;

        submitButton.textContent =
            'Search for Matches';

    }

});

// ==========================================
// 4. CREATE MATCH CARD
// ==========================================

function createMatchCard(item, index) {

    const card = createElement(
        'div',
        'match-card'
    );

    // Validate image filename before using it.

    if (
        typeof item.imageName !== 'string' ||
        item.imageName !== item.imageName.split(/[\\/]/).pop() ||
        !/^found-[a-f0-9-]+\.(jpg|jpeg|png|webp)$/i.test(item.imageName)
    ) {
        return;
    }

    // Item image

    const image = document.createElement('img');

    image.src =
        '/uploads/' +
        encodeURIComponent(item.imageName);

    image.alt = 'Matching found item';

    image.loading = 'lazy';

    image.onerror = function() {

        image.style.display = 'none';

    };

    card.appendChild(image);

    // Match heading

    card.appendChild(
        createElement(
            'h3',
            '',
            `Match ${index + 1}`
        )
    );

    card.appendChild(
        createElement(
            'p',
            '',
            'Potentially matching found item.'
        )
    );

    // ======================================
    // PUBLIC VERIFICATION QUESTION
    // ======================================

    const questionBox = createElement(
        'div',
        'question-box'
    );

    questionBox.appendChild(
        createElement(
            'strong',
            '',
            'Owner Verification Question'
        )
    );

    questionBox.appendChild(
        createElement(
            'p',
            '',
            item.verificationQuestion ||
            'Verification question unavailable.'
        )
    );

    card.appendChild(questionBox);

    // ======================================
    // MASKED FINDER CONTACT CARD
    // ======================================

    const lockedCard = createElement(
        'div',
        'locked-card'
    );

    lockedCard.appendChild(
        createElement(
            'p',
            '',
            'Finder Name: 🔒 Hidden'
        )
    );

    lockedCard.appendChild(
        createElement(
            'p',
            '',
            'Phone Number: 🔒 Hidden'
        )
    );

    lockedCard.appendChild(
        createElement(
            'p',
            '',
            'Pickup Location: 🔒 Hidden'
        )
    );

    lockedCard.appendChild(
        createElement(
            'p',
            '',
            'Verify ownership to unlock contact details.'
        )
    );

    card.appendChild(lockedCard);

    // ======================================
    // ANSWER VERIFICATION FORM
    // ======================================

    const verifyForm = createElement(
        'form',
        'verify-form'
    );

    const answerLabel = createElement(
        'label',
        '',
        'Enter your answer:'
    );

    const answerInput =
        document.createElement('input');

    answerInput.type = 'text';

    answerInput.placeholder =
        'Enter the answer to the security question';

    answerInput.required = true;

    answerInput.maxLength = 200;

    answerInput.autocomplete = 'off';

    const verifyButton = createElement(
        'button',
        'verify-button',
        '🔓 Verify & Unlock Contact'
    );

    verifyButton.type = 'submit';

    const message = createElement(
        'p',
        ''
    );

    message.setAttribute('role', 'status');

    message.setAttribute(
        'aria-live',
        'polite'
    );

    verifyForm.appendChild(answerLabel);

    verifyForm.appendChild(answerInput);

    verifyForm.appendChild(verifyButton);

    verifyForm.appendChild(message);

    card.appendChild(verifyForm);

    // Add card to results

    resultsContainer.appendChild(card);

    // ======================================
    // 5. VERIFY CLAIMANT ANSWER
    // ======================================

    verifyForm.addEventListener(
        'submit',
        async function(event) {

            event.preventDefault();

            const answer = answerInput.value.trim();

            if (!answer) {

                showMessage(
                    message,
                    'Please enter your answer.',
                    'error'
                );

                return;

            }

            verifyButton.disabled = true;

            verifyButton.textContent =
                'Verifying ownership...';

            message.textContent = '';

            try {

                const response = await fetch(
                    '/verify-item',
                    {

                        method: 'POST',

                        headers: {
                            'Content-Type': 'application/json'
                        },

                        body: JSON.stringify({

                            imageName: item.imageName,

                            answer: answer

                        })

                    }
                );

                const result = await response.json();

                // ==================================
                // INCORRECT ANSWER
                // ==================================

                if (!response.ok) {

                    showMessage(
                        message,
                        result.message ||
                        'Verification failed.',
                        'error'
                    );

                    if (response.status === 429) {

                        verifyButton.disabled = true;

                        verifyButton.textContent =
                            'Too Many Attempts';

                    } else {

                        verifyButton.disabled = false;

                        verifyButton.textContent =
                            '🔓 Verify & Unlock Contact';

                    }

                    answerInput.value = '';

                    return;

                }

                // ==================================
                // VALIDATE SUCCESS RESPONSE
                // ==================================

                if (
                    !result.success ||
                    !result.contact ||
                    typeof result.contact.finderName !== 'string' ||
                    typeof result.contact.phone !== 'string' ||
                    typeof result.contact.location !== 'string'
                ) {

                    throw new Error(
                        'Invalid verification response.'
                    );

                }

                // ==================================
                // 6. UNLOCK CONTACT DETAILS
                // ==================================

                showMessage(
                    message,
                    '✓ Ownership verification successful!',
                    'success'
                );

                // Remove locked details and form.

                lockedCard.remove();

                verifyForm.remove();

                // Create contact card.

                const contactCard = createElement(
                    'div',
                    'contact-card'
                );

                contactCard.appendChild(
                    createElement(
                        'h3',
                        '',
                        '✓ Verified! Finder Contact Details'
                    )
                );

                // Finder name

                contactCard.appendChild(
                    createElement(
                        'p',
                        '',
                        'Finder Name: ' +
                        result.contact.finderName
                    )
                );

                // Finder phone

                contactCard.appendChild(
                    createElement(
                        'p',
                        '',
                        'Phone Number: ' +
                        result.contact.phone
                    )
                );

                // ==================================
                // 7. HIGHLIGHT PICKUP POINT
                // ==================================

                const pickup = createElement(
                    'div',
                    'pickup-location'
                );

                pickup.appendChild(
                    createElement(
                        'strong',
                        '',
                        '📍 PICKUP POINT'
                    )
                );

                pickup.appendChild(
                    createElement(
                        'div',
                        'location-name',
                        result.contact.location
                    )
                );

                pickup.appendChild(
                    createElement(
                        'p',
                        '',
                        'Please contact the finder before collecting your item.'
                    )
                );

                contactCard.appendChild(pickup);

                card.appendChild(contactCard);

                // Remove temporary answer

                answerInput.value = '';

            } catch (error) {

                console.error(
                    'Verification error:',
                    error
                );

                showMessage(
                    message,
                    'Unable to verify ownership. Please try again.',
                    'error'
                );

                verifyButton.disabled = false;

                verifyButton.textContent =
                    '🔓 Verify & Unlock Contact';

            }

        }
    );

}

// ==========================================
// 8. INITIAL PAGE MESSAGE
// ==========================================

console.log(
    'Campus Lost & Found frontend loaded successfully.'
);


// // Handle Found Item

// // Handle Found Item
// document.getElementById('found-form').addEventListener('submit', async function(event) {
//     event.preventDefault();

//     const fileInput = document.getElementById('found-image');

//     if (fileInput.files.length > 0) {
//         const formData = new FormData();

//         formData.append('found-image', fileInput.files[0]);
//         formData.append('finderName', document.getElementById('finder-name').value);
//         formData.append('phone', document.getElementById('finder-phone').value);
//         formData.append('location', document.getElementById('found-location').value);

//         try {
//             const response = await fetch('/upload-found', {
//                 method: 'POST',
//                 body: formData
//             });

//             const data = await response.json();

//             console.log("Server response:", data);
//             console.log("Duplicate status:", data.duplicate);

//             if (data.duplicate === true) {
//                 alert('Image already present in database!');
//                 return;
//             }           

//             // Check for other errors
//             if (!response.ok) {
//                 alert(data.message || 'Upload failed!');
//                 return;
//             }

//             // Successful upload
//             alert('Success! Item added to the Database and ML system.');

//             // Clear the form
//             document.getElementById('found-form').reset();

//         } catch (error) {
//             console.error('Error uploading:', error);
//             alert('Something went wrong while uploading.');
//         }
//     } else {
//         alert('Please select an image first.');
//     }
// });

// // handle Lost Item (Search)
// document.getElementById('lost-form').addEventListener('submit', async function(event) {
//     event.preventDefault();
//     const fileInput = document.getElementById('lost-image');
//     const resultsContainer = document.getElementById('results-container');
    
//     if (fileInput.files.length > 0) {
//         // show a loading message
//         resultsContainer.innerHTML = "<h3>Running AI Matcher... Please wait...</h3>";
        
//         const formData = new FormData();
//         formData.append('lost-image', fileInput.files[0]);

//         try {
//             const response = await fetch('/upload-lost', {
//                 method: 'POST',
//                 body: formData
//             });
//             const data = await response.json();
            
//             resultsContainer.innerHTML = "<h3>Top Matches:</h3>";

//             // loop through the database results and build the UI cards
//             if (data.matches && data.matches.length > 0) {
//                 data.matches.forEach(item => {
//                     const matchCard = document.createElement('div');
//                     matchCard.style.border = "1px solid #ccc";
//                     matchCard.style.padding = "15px";
//                     matchCard.style.marginTop = "15px";
//                     matchCard.style.borderRadius = "8px";
//                     matchCard.style.backgroundColor = "#fff";
//                     matchCard.style.boxShadow = "0 4px 8px rgba(0,0,0,0.1)";

//                     // draw the image andthe contact info
//                     matchCard.innerHTML = `
//                         <img src="/uploads/${item.imageName}" style="width: 200px; border-radius: 8px;"><br>
//                         <h4 style="margin-top: 10px; color: #1a73e8;">Match Found!</h4>
//                         <p><strong>Found by:</strong> ${item.finderName || 'Unknown'}</p>
//                         <p><strong>Phone:</strong> ${item.phone || 'Unknown'}</p>
//                         <p><strong>Location Found:</strong> ${item.location || 'Unknown'}</p>
//                     `;
                    
//                     resultsContainer.appendChild(matchCard);
//                 });
//             } else {
//                 resultsContainer.innerHTML = "<h3>No matches found in the dataset.</h3>";
//             }

//         } catch (error) {
//             console.error("Error searching:", error);
//             resultsContainer.innerHTML = "<h3 style='color:red;'>Error running search.</h3>";
//         }
//     }
// });