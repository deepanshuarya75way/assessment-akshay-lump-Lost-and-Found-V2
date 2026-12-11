
const express = require('express');
const multer = require('multer');
const mongoose = require('mongoose');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const app = express();

// ==========================================
// 1. PROJECT CONFIGURATION
// ==========================================

const PORT = process.env.PORT || 3000;

const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const UPLOAD_DIR = path.join(ROOT_DIR, 'uploads');
const MATCHER_PATH = path.join(ROOT_DIR, 'matcher.py');

const MONGO_URI =
    process.env.MONGO_URI ||
    'mongodb://127.0.0.1:27017/campus-lost-found';

const PYTHON =
    process.env.PYTHON ||
    (process.platform === 'win32' ? 'python' : 'python3');

const MAX_FILE_SIZE = 10 * 1024 * 1024;

const HASH_ITERATIONS = 210000;

const MAX_ATTEMPTS = 5;
const ATTEMPT_WINDOW = 15 * 60 * 1000;

// Create uploads folder.

if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Check required folders and files.

if (!fs.existsSync(PUBLIC_DIR)) {
    throw new Error('Public folder not found!');
}

if (!fs.existsSync(MATCHER_PATH)) {
    throw new Error('matcher.py not found!');
}

// ==========================================
// 2. MIDDLEWARE
// ==========================================

app.use(express.json({ limit: '20kb' }));

app.use(express.static(PUBLIC_DIR));

// ==========================================
// 3. MONGODB SCHEMA
// ==========================================

const itemSchema = new mongoose.Schema({

    imageName: {
        type: String,
        required: true,
        unique: true
    },

    finderName: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },

    phone: {
        type: String,
        required: true,
        trim: true,
        maxlength: 30
    },

    location: {
        type: String,
        required: true,
        trim: true,
        maxlength: 200
    },

    // No duplicate image checking.
    // No unique or index constraint on imageHash.

    verificationQuestion: {
        type: String,
        required: true,
        maxlength: 200
    },

    verificationAnswerHash: {
        type: String,
        required: true,
        select: false
    },

    verificationSalt: {
        type: String,
        required: true,
        select: false
    },

    verificationHint: {
        type: String,
        default: '',
        select: false
    },

    createdAt: {
        type: Date,
        default: Date.now
    }

});

const FoundItem = mongoose.model(
    'FoundItem',
    itemSchema
);

// ==========================================
// 4. ANSWER HASHING FUNCTIONS
// ==========================================

function normalizeAnswer(answer) {

    return answer
        .normalize('NFKC')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();

}

function createAnswerCredentials(answer) {

    const salt = crypto
        .randomBytes(32)
        .toString('hex');

    const hash = crypto.pbkdf2Sync(
        normalizeAnswer(answer),
        salt,
        HASH_ITERATIONS,
        64,
        'sha512'
    ).toString('hex');

    return {
        salt,
        hash
    };

}

function verifyAnswer(answer, salt, storedHash) {

    const submittedHash = crypto.pbkdf2Sync(
        normalizeAnswer(answer),
        salt,
        HASH_ITERATIONS,
        64,
        'sha512'
    );

    const expectedHash = Buffer.from(
        storedHash,
        'hex'
    );

    return (
        submittedHash.length === expectedHash.length &&
        crypto.timingSafeEqual(
            submittedHash,
            expectedHash
        )
    );

}

// ==========================================
// 5. MULTER CONFIGURATION
// ==========================================

const storage = multer.diskStorage({

    destination: (req, file, cb) => {
        cb(null, UPLOAD_DIR);
    },

    filename: (req, file, cb) => {

        const extension = path
            .extname(file.originalname)
            .toLowerCase();

        const prefix =
            file.fieldname === 'found-image'
                ? 'found-'
                : 'lost-';

        const filename =
            prefix + crypto.randomUUID() + extension;

        cb(null, filename);

    }

});

const upload = multer({

    storage,

    limits: {
        fileSize: MAX_FILE_SIZE,
        files: 1
    },

    fileFilter: (req, file, cb) => {

        const allowedTypes = [
            'image/jpeg',
            'image/png',
            'image/webp'
        ];

        if (!allowedTypes.includes(file.mimetype)) {

            return cb(
                new Error(
                    'Only JPG, PNG and WEBP images are allowed.'
                )
            );

        }

        cb(null, true);

    }

});

// ==========================================
// 6. PYTHON AI MATCHER
// ==========================================

function runPython(action, imagePath) {

    return new Promise((resolve, reject) => {

        const pythonProcess = spawn(
            PYTHON,
            [
                MATCHER_PATH,
                action,
                imagePath
            ],
            {
                cwd: ROOT_DIR,
                env: {
                    ...process.env,
                    TF_CPP_MIN_LOG_LEVEL: '3'
                }
            }
        );

        let stdout = '';
        let stderr = '';
        let finished = false;

        pythonProcess.stdout.on('data', data => {
            stdout += data.toString();
        });

        pythonProcess.stderr.on('data', data => {
            stderr += data.toString();
        });

        pythonProcess.on('error', error => {

            if (finished) return;

            finished = true;

            reject(
                new Error(
                    'Python could not start: ' +
                    error.message
                )
            );

        });

        pythonProcess.on('close', code => {

            if (finished) return;

            finished = true;

            if (code !== 0) {

                reject(
                    new Error(
                        stderr ||
                        `Python exited with code ${code}`
                    )
                );

                return;

            }

            resolve({
                stdout: stdout.trim(),
                stderr: stderr.trim()
            });

        });

    });

}

// ==========================================
// 7. SERVE UPLOADED IMAGES
// ==========================================

app.use(
    '/uploads',
    express.static(UPLOAD_DIR, {
        dotfiles: 'deny',
        index: false
    })
);

// ==========================================
// 8. HOMEPAGE
// ==========================================

app.get('/', (req, res) => {

    res.sendFile(
        path.join(PUBLIC_DIR, 'index.html')
    );

});

// ==========================================
// 9. UPLOAD FOUND ITEM
// ==========================================

app.post(
    '/upload-found',
    upload.single('found-image'),
    async (req, res) => {

        let imagePath = null;
        let fingerprintPath = null;
        let databaseSaved = false;

        try {

            if (!req.file) {

                return res.status(400).json({
                    success: false,
                    message: 'Please upload an image.'
                });

            }

            imagePath = req.file.path;

            const finderName =
                (req.body.finderName || '').trim();

            const phone =
                (req.body.phone || '').trim();

            const location =
                (req.body.location || '').trim();

            const question =
                (req.body.verificationQuestion || '').trim();

            const answer =
                (req.body.verificationAnswer || '').trim();

            const hint =
                (req.body.verificationHint || '').trim();

            // Validate required fields.

            if (
                !finderName ||
                !phone ||
                !location ||
                !question ||
                !answer
            ) {

                return res.status(400).json({
                    success: false,
                    message: 'Please fill in all required fields.'
                });

            }

            if (
                finderName.length > 100 ||
                phone.length > 30 ||
                location.length > 200 ||
                question.length > 200 ||
                answer.length > 200 ||
                hint.length > 200 ||
                answer.length < 2
            ) {

                return res.status(400).json({
                    success: false,
                    message: 'Invalid field length.'
                });

            }

            // Generate secure answer credentials.

            const credentials =
                createAnswerCredentials(answer);

            // Generate AI fingerprint.

            const pythonResult = await runPython(
                'save',
                imagePath
            );

            if (
                !pythonResult.stdout
                    .split(/\r?\n/)
                    .includes('DONE_SAVING')
            ) {

                throw new Error(
                    'AI fingerprint generation failed: ' +
                    pythonResult.stderr
                );

            }

            fingerprintPath = imagePath + '.npy';

            // Save found item in MongoDB.
            // No duplicate-image check is performed.

            const newItem = new FoundItem({

                imageName: req.file.filename,

                finderName,

                phone,

                location,

                verificationQuestion: question,

                verificationAnswerHash:
                    credentials.hash,

                verificationSalt:
                    credentials.salt,

                verificationHint: hint

            });

            await newItem.save();

            databaseSaved = true;

            console.log(
                'Found item successfully saved:',
                req.file.filename
            );

            return res.status(201).json({

                success: true,

                message: 'Found item successfully saved!',

                item: {
                    imageName: req.file.filename
                }

            });

        } catch (error) {

            console.error(
                'Found item upload error:',
                error
            );

            return res.status(500).json({

                success: false,

                message:
                    error.message ||
                    'Unable to save found item.'

            });

        } finally {

            // Remove incomplete files after failure.

            if (!databaseSaved) {

                for (const file of [
                    fingerprintPath,
                    imagePath
                ]) {

                    if (file && fs.existsSync(file)) {
                        fs.unlinkSync(file);
                    }

                }

            }

        }

    }
);

// ==========================================
// END OF PART 1
// PASTE PART 2 BELOW THIS LINE
// ==========================================

// ==========================================
// 10. UPLOAD LOST ITEM AND SEARCH
// ==========================================

app.post(
    '/upload-lost',
    upload.single('lost-image'),
    async (req, res) => {

        let imagePath = null;

        try {

            if (!req.file) {

                return res.status(400).json({
                    success: false,
                    message: 'Please upload a lost item image.'
                });

            }

            imagePath = req.file.path;

            const pythonResult = await runPython(
                'search',
                imagePath
            );

            const matchLine = pythonResult.stdout
                .split(/\r?\n/)
                .find(line =>
                    line.startsWith('MATCHES:')
                );

            if (!matchLine) {

                throw new Error(
                    'AI matcher did not return matches.'
                );

            }

            const matchedImages = matchLine
                .substring('MATCHES:'.length)
                .split(',')
                .map(name => name.trim())
                .filter(name =>
                    /^found-[a-f0-9-]+\.(jpg|jpeg|png|webp)$/i
                        .test(name)
                );

            // Fetch public fields only.

            const databaseResults = await FoundItem.find({
                imageName: {
                    $in: matchedImages
                }
            })
            .select(
                'imageName verificationQuestion'
            )
            .lean();

            // Preserve AI matching order.

            const itemMap = new Map(
                databaseResults.map(item => [
                    item.imageName,
                    item
                ])
            );

            const matches = matchedImages
                .map(filename => itemMap.get(filename))
                .filter(Boolean)
                .map(item => ({

                    imageName: item.imageName,

                    verificationQuestion:
                        item.verificationQuestion

                }));

            return res.status(200).json({

                success: true,

                matches

            });

        } catch (error) {

            console.error(
                'Lost item search error:',
                error
            );

            return res.status(500).json({

                success: false,

                matches: [],

                message:
                    'Unable to search for matching items.'

            });

        } finally {

            if (
                imagePath &&
                fs.existsSync(imagePath)
            ) {

                fs.unlinkSync(imagePath);

            }

        }

    }
);

// ==========================================
// 11. VERIFICATION RATE LIMITING
// ==========================================

const verificationAttempts = new Map();

function getAttemptRecord(key) {

    const now = Date.now();

    let record = verificationAttempts.get(key);

    if (
        !record ||
        now - record.startTime >= ATTEMPT_WINDOW
    ) {

        record = {
            count: 0,
            startTime: now
        };

        verificationAttempts.set(key, record);

    }

    return record;

}

// ==========================================
// 12. VERIFY ITEM API
// ==========================================

app.post(
    '/verify-item',
    async (req, res) => {

        try {

            const {
                imageName,
                answer
            } = req.body || {};

            if (
                typeof imageName !== 'string' ||
                typeof answer !== 'string' ||
                !answer.trim() ||
                answer.length > 200 ||
                !/^found-[a-f0-9-]+\.(jpg|jpeg|png|webp)$/i
                    .test(imageName)
            ) {

                return res.status(400).json({

                    success: false,

                    message: 'Invalid verification request.'

                });

            }

            // Check rate limit.

            const key = `${req.ip}:${imageName}`;

            const record = getAttemptRecord(key);

            if (record.count >= MAX_ATTEMPTS) {

                return res.status(429).json({

                    success: false,

                    message:
                        'Too many attempts. Please try again after 15 minutes.'

                });

            }

            // Retrieve private answer hash and salt.

            const item = await FoundItem.findOne({
                imageName
            })
            .select(
                '+verificationAnswerHash +verificationSalt'
            );

            if (!item) {

                return res.status(404).json({

                    success: false,

                    message: 'Item not found.'

                });

            }

            // Compare submitted answer.

            const correct = verifyAnswer(
                answer,
                item.verificationSalt,
                item.verificationAnswerHash
            );

            if (!correct) {

                record.count++;

                return res.status(401).json({

                    success: false,

                    message:
                        'Incorrect answer. Please try again.'

                });

            }

            // Successful verification.

            verificationAttempts.delete(key);

            console.log(
                'Ownership verified:',
                imageName
            );

            // Return contact information only after verification.

            return res.status(200).json({

                success: true,

                verified: true,

                message:
                    'Ownership verification successful!',

                contact: {

                    finderName: item.finderName,

                    phone: item.phone,

                    location: item.location

                }

            });

        } catch (error) {

            console.error(
                'Verification error:',
                error
            );

            return res.status(500).json({

                success: false,

                message:
                    'Unable to verify ownership.'

            });

        }

    }
);

// ==========================================
// 13. CLEAN EXPIRED ATTEMPTS
// ==========================================

const cleanupInterval = setInterval(() => {

    const now = Date.now();

    for (const [key, record] of verificationAttempts) {

        if (
            now - record.startTime >= ATTEMPT_WINDOW
        ) {

            verificationAttempts.delete(key);

        }

    }

}, 5 * 60 * 1000);

if (typeof cleanupInterval.unref === 'function') {
    cleanupInterval.unref();
}

// ==========================================
// 14. ERROR HANDLING
// ==========================================

app.use((err, req, res, next) => {

    console.error(
        'Server error:',
        err.message
    );

    if (err instanceof multer.MulterError) {

        let message = err.message;

        if (err.code === 'LIMIT_FILE_SIZE') {

            message =
                'Image size must be less than 10 MB.';

        }

        return res.status(400).json({

            success: false,

            message

        });

    }

    return res.status(400).json({

        success: false,

        message:
            err.message || 'Something went wrong.'

    });

});

// ==========================================
// 15. START SERVER
// ==========================================

async function startServer() {

    try {

        await mongoose.connect(MONGO_URI);

        console.log(
            'MongoDB connected successfully!'
        );

        // No imageHash migration or duplicate index
        // creation is needed in this version.

        // Initialize the remaining schema indexes.

        await FoundItem.init();

        console.log(
            'MongoDB indexes initialized.'
        );

        app.listen(PORT, () => {

            console.log('===================================');

            console.log(' CAMPUS LOST & FOUND');

            console.log('===================================');

            console.log(
                `Server running at http://localhost:${PORT}`
            );

            console.log('MongoDB: Connected');

            console.log(`Python: ${PYTHON}`);

            console.log('AI Matcher: Enabled');

            console.log('Duplicate Image Check: Disabled');

            console.log('Secure Answer Hashing: Enabled');

            console.log('Verification API: Enabled');

            console.log('Contact Unlock: Enabled');

            console.log('===================================');

        });

    } catch (error) {

        console.error(
            'SERVER STARTUP FAILED:',
            error
        );

        process.exit(1);

    }

}

startServer();
