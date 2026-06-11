const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_NAMES = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
];

/**
 * Logs specified message to console in an organized log message
 *
 * @param {String} logger
 * @param {String} message
 */
function log(logger = 'SYSTEM', message) {
    let dt = new Date();
    let timeStamp = dt.toLocaleString([], { hour12: true, timeZone: 'America/New_York' }).replace(', ', ' ').split(' ');
    timeStamp[1] += ':' + dt.getMilliseconds().toString().padStart(3, '0') + 'ms';
    timeStamp = timeStamp.join(' ');
    console.log(`[${timeStamp}][${logger}] ${message}`);
}

/**
 * Returns a Promise which is resolved after the specified amount of milliseconds.
 *
 * @param {Number} milliseconds
 * @returns {Promise<void>}
 */
async function async_wait(milliseconds) {
    return new Promise((resolve, _) => setTimeout((r) => r(), Math.max(1, milliseconds), resolve));
}

/**
 * Generates and returns a random hexadecimal string of the given size.
 *
 * @param {Number} size
 * @returns {String}
 */
function random_string(size) {
    return [...Array(Math.max(1, size))].map(() => Math.floor(Math.random() * 16).toString(16)).join('');
}

/**
 * Returns a random number between the specified min and max range.
 * Note! This method is inclusive thus min or max may be returned.
 *
 * @param {Number} min
 * @param {Number} max
 * @returns {Number}
 */
function random_number(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Wraps the provided number inside the specified range between min and max.
 *
 * @param {Number} number
 * @param {Number} min
 * @param {Number} max
 * @returns {Number}
 */
function wrap_number(number, min, max) {
    // Determine if the number is outside the specified bounds
    const range = max - min;
    const direction = number < min ? 1 : number > max ? -1 : 0;
    if (direction !== 0) {
        const distance = direction == 1 ? min - number : number - max;
        number += direction * (range * Math.ceil(distance / range));
    }

    return number;
}

/**
 * Returns a boolean specifying whether local storage is supported.
 *
 * @returns {Boolean}
 */
function local_storage_supported() {
    try {
        localStorage.setItem('ls_test', 'true');
        localStorage.removeItem('ls_test');
        return true;
    } catch (err) {
        return false;
    }
}

/**
 * Returns a clamped/truncated string of the specified length.
 *
 * @param {String} string
 * @param {Number} length
 * @param {String=} trail
 * @returns {String}
 */
function clamp_string(string, length, trail = '...') {
    return string.length > length ? string.substring(0, length) + trail : string;
}

const TRACK_WEIGHTS_KEY = 'true_shuffle_track_weights';
const TRACK_WEIGHT_MIN = 1;
const TRACK_WEIGHT_MAX = 5;

/**
 * Returns the persisted weight for a track (1-5). Defaults to 1 when unrated.
 *
 * @param {String} track_id
 * @param {Number=} default_weight
 * @returns {Number}
 */
function get_track_weight(track_id, default_weight = TRACK_WEIGHT_MIN) {
    if (!track_id) return default_weight;
    try {
        const weights = JSON.parse(localStorage.getItem(TRACK_WEIGHTS_KEY) || '{}');
        const weight = weights[track_id];
        if (weight === undefined) return default_weight;
        return Math.min(TRACK_WEIGHT_MAX, Math.max(TRACK_WEIGHT_MIN, weight));
    } catch (err) {
        return default_weight;
    }
}

/**
 * Persists a weight (1-5) for the specified track.
 *
 * @param {String} track_id
 * @param {Number} weight
 */
function set_track_weight(track_id, weight) {
    if (!track_id) return;
    const clamped = Math.min(TRACK_WEIGHT_MAX, Math.max(TRACK_WEIGHT_MIN, weight));
    try {
        const weights = JSON.parse(localStorage.getItem(TRACK_WEIGHTS_KEY) || '{}');
        weights[track_id] = clamped;
        localStorage.setItem(TRACK_WEIGHTS_KEY, JSON.stringify(weights));
    } catch (err) {
        log('ERROR', 'Failed to persist track weight.');
    }
}

const RECENT_SHUFFLE_HISTORY_KEY = 'true_shuffle_recent_shuffle_history';
const RECENT_SHUFFLE_HISTORY_LIMIT = 5;
const RECENT_SHUFFLE_DEBIAS_FACTOR = 0.4;
const CONSECUTIVE_TRACK_DEBIAS_FACTOR = 0.05;

/**
 * Returns persisted recent shuffle sessions used for debiasing repeats.
 *
 * @returns {Array<{at: Number, track_ids: Array<String>}>}
 */
function get_recent_shuffle_history() {
    try {
        return JSON.parse(localStorage.getItem(RECENT_SHUFFLE_HISTORY_KEY) || '[]');
    } catch (err) {
        return [];
    }
}

/**
 * Stores the track ids from a shuffle session so future shuffles can debias them.
 *
 * @param {Array<String>} track_ids
 */
function record_recent_shuffle_history(track_ids) {
    if (!Array.isArray(track_ids) || track_ids.length === 0) return;

    try {
        const history = get_recent_shuffle_history();
        history.unshift({
            at: Date.now(),
            track_ids: track_ids.filter(Boolean),
        });

        while (history.length > RECENT_SHUFFLE_HISTORY_LIMIT) history.pop();
        localStorage.setItem(RECENT_SHUFFLE_HISTORY_KEY, JSON.stringify(history));
    } catch (err) {
        log('ERROR', 'Failed to persist recent shuffle history.');
    }
}

/**
 * Returns a multiplier (0-1) that lowers weight for tracks from recent shuffles.
 *
 * @param {String} track_id
 * @returns {Number}
 */
function get_track_debias_multiplier(track_id) {
    if (!track_id) return 1;

    let multiplier = 1;
    for (const session of get_recent_shuffle_history()) {
        if (session.track_ids.includes(track_id)) {
            multiplier *= RECENT_SHUFFLE_DEBIAS_FACTOR;
        }
    }

    return multiplier;
}

/**
 * Combines user rating weight with recent-play debias and consecutive-track penalties.
 *
 * @param {Object} song
 * @param {Object} options
 * @param {Boolean} options.weighted_shuffle
 * @param {Boolean} options.debias_recent
 * @param {String|null} options.prev_track_id
 * @returns {Number}
 */
function get_effective_track_weight(
    song,
    { weighted_shuffle = false, debias_recent = false, prev_track_id = null } = {}
) {
    let weight = weighted_shuffle ? song.weight ?? TRACK_WEIGHT_MIN : 1;

    if (debias_recent) {
        weight *= get_track_debias_multiplier(song.id);

        if (prev_track_id && song.id === prev_track_id) {
            weight *= CONSECUTIVE_TRACK_DEBIAS_FACTOR;
        }
    }

    return Math.max(0.001, weight);
}

/**
 * Picks a random index from the provided weights array.
 *
 * @param {Array<Number>} weights
 * @returns {Number}
 */
function weighted_random_index(weights) {
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    if (total <= 0) return random_number(0, weights.length - 1);

    let roll = Math.random() * total;
    for (let i = 0; i < weights.length; i++) {
        roll -= weights[i];
        if (roll <= 0) return i;
    }

    return weights.length - 1;
}

/**
 * Performs a weighted shuffle where higher-weight items are more likely to appear earlier.
 *
 * @param {Array} array
 * @param {Function=} get_weight
 * @returns {Array}
 */
function weighted_shuffle(array, get_weight = (item) => item.weight ?? TRACK_WEIGHT_MIN) {
    return array
        .map((item) => ({
            item,
            key: Math.pow(Math.random(), 1 / Math.max(get_weight(item), 0.001)),
        }))
        .sort((a, b) => b.key - a.key)
        .map(({ item }) => item);
}

/**
 * Returns a batch of items picked without replacement, biased by weight.
 *
 * @param {Array} array
 * @param {Number} batch_size
 * @param {Function=} get_weight
 * @returns {Array}
 */
function get_weighted_spread_batch(array, batch_size, get_weight = (item) => item.weight ?? TRACK_WEIGHT_MIN) {
    if (Number.isNaN(batch_size) || batch_size < 1) throw new Error('Invalid batch_size provided');
    if (array.length <= batch_size) return weighted_shuffle([...array], (item) => get_weight(item));

    const remaining = [...array];
    const batch = [];
    let prev_track_id = null;

    while (batch.length < batch_size && remaining.length > 0) {
        let pool = remaining;
        if (prev_track_id && remaining.length > 1) {
            const without_consecutive = remaining.filter((item) => item.id !== prev_track_id);
            if (without_consecutive.length > 0) pool = without_consecutive;
        }

        const weights = pool.map((item) => get_weight(item, prev_track_id));
        const pool_pick = weighted_random_index(weights);
        const selected = pool[pool_pick];
        const pick = remaining.indexOf(selected);

        batch.push(remaining.splice(pick, 1)[0]);
        prev_track_id = selected.id;
    }

    return batch;
}

/**
 * Weighted spread batch that avoids adjacent tracks from the same playlist adder when possible.
 *
 * @param {Array} array
 * @param {Number} batch_size
 * @param {Function=} get_weight
 * @returns {Array}
 */
function get_weighted_spread_batch_no_adjacent(
    array,
    batch_size,
    get_weight = (item) => item.weight ?? TRACK_WEIGHT_MIN
) {
    if (Number.isNaN(batch_size) || batch_size < 1) throw new Error('Invalid batch_size provided');
    if (array.length <= batch_size) batch_size = array.length;

    const remaining = [...array];
    const batch = [];
    let prev_adder = null;
    let prev_track_id = null;

    while (batch.length < batch_size && remaining.length > 0) {
        let eligible = remaining
            .map((item, index) => ({ item, index }))
            .filter(
                ({ item }) =>
                    (item.added_by_id !== prev_adder || remaining.length === 1) &&
                    (item.id !== prev_track_id || remaining.length === 1)
            );

        if (eligible.length === 0) {
            eligible = remaining.map((item, index) => ({ item, index }));
        }

        const weights = eligible.map(({ item }) => get_weight(item, prev_track_id));
        const eligible_pick = weighted_random_index(weights);
        const pick = eligible[eligible_pick].index;
        const selected = remaining.splice(pick, 1)[0];

        batch.push(selected);
        prev_adder = selected.added_by_id;
        prev_track_id = selected.id;
    }

    return batch;
}

/**
 * Performs a per item swap shuffle powered by the Math.random() generator.
 *
 * @param {Array} array
 * @returns {Array}
 */
function swap_shuffle(array) {
    // Handle scenario for less than 2 items
    if (array.length < 2) return array;

    // Perform a swap shuffle on the provided array
    for (let i = 0; i < array.length; i++) {
        // Determine a random index with which we will swap current element
        const rand = random_number(0, array.length - 1);
        const temp = array[rand];

        // Swap the current item with the randomly picked item
        array[rand] = array[i];
        array[i] = temp;
    }

    // Return the shuffled array
    return array;
}

/**
 * Performs a swap shuffle on specified batch sizes in the provided array.
 *
 * @param {Array} array
 * @returns {Array}
 */
function batch_swap_shuffle(array, size) {
    // Determine if a batch size automatically if one is not provided based on an array size of 100
    size = Math.max(1, size || Math.round(array.length / 10));

    // Generate shuffled batches from the provided array
    const batches = [];
    const iterations = Math.ceil(array.length / size);
    for (let i = 0; i < iterations; i++) {
        const batch = array.slice(i * size, i * size + size);
        swap_shuffle(batch);
        batches.push(batch);
    }

    // Return the batches as a single array
    return batches.flat();
}

/**
 * Returns a batch array of specified batch_size length using random selections over the specified sample_size ranges.
 *
 * @param {Array} array
 * @param {Number} batch_size
 * @param {Number=} sample_size
 * @returns {Array}
 */
function get_spread_batch(array, batch_size, sample_size) {
    // Ensure we receive a valid batch size
    if (Number.isNaN(batch_size) || batch_size < 1) throw new Error('Invalid batch_size provided');

    // Determine if a sample size automatically if one is not provided based on an array size of 100
    sample_size = Math.max(1, sample_size || Math.ceil(array.length / 10));

    // Handle scenario for less array items than batch size
    if (array.length < batch_size) return array;

    // Generate a random of batch of items picked randomly based on sample size based random increments
    let batch = [];
    let cache = {};
    let cursor = random_number(0, array.length - 1);
    for (let i = 0; i < batch_size; i++) {
        // Randomly adjust the cursor and wrap it around if it passes array length
        while (cache[cursor]) cursor += random_number(0, sample_size);
        if (cursor >= array.length) cursor = wrap_number(cursor, 0, array.length - 1);

        // Store the item at the cursor in our batch
        cache[cursor] = true;
        batch.push(array[cursor]);
    }

    return batch;
}

/**
 * Returns a batch array of specified batch_size length using random selections over the specified sample_size ranges.
 * Attempts to select unique adder id's up to 10 times first to avoid adjacent adders. (Adder is person who adds track to a playlist)
 *
 * @param {Array} array
 * @param {Number} batch_size
 * @param {Number=} sample_size
 * @returns {Array}
 */
function get_spread_batch_no_adjacent(array, batch_size, sample_size) {
    // Ensure we receive a valid batch size
    if (Number.isNaN(batch_size) || batch_size < 1) throw new Error('Invalid batch_size provided');

    // Determine if a sample size automatically if one is not provided based on an array size of 100
    sample_size = Math.max(1, sample_size || Math.ceil(array.length / 10));

    // Handle scenario for less array items than batch size
    if (array.length < batch_size) batch_size = array.length;

	const maxAltSearchs = 25;

    // Generate a random of batch of items picked randomly based on sample size based random increments
    let batch = [];
    let cache = {};
    let cursor = random_number(0, array.length - 1);
	let altSearchCounter = 0;
	let prev_adder = null;
    for (let i = 0; i < batch_size; i++) {
        // Randomly adjust the cursor and wrap it around if it passes array length
        while ((cache[cursor] || array[cursor].added_by_id == prev_adder) && altSearchCounter < maxAltSearchs) 
		{
            //if (cache[cursor]) console.log(array[cursor].added_by_id + " song is already in batch, curr search count: " + altSearchCounter);
            //if (array[cursor].added_by_id == prev_adder) console.log(array[cursor].added_by_id + " matches previous, searching, curr search count: " + altSearchCounter);
			cursor += random_number(0, sample_size);
			if (cursor >= array.length) cursor = wrap_number(cursor, 0, array.length - 1);
			altSearchCounter++;
		}
        //Backup if non-duplicate song replacement can't be found, allows for back-to-back same id
        if (altSearchCounter == maxAltSearchs)
        {
            while (cache[cursor])
            {
                cursor++;
                cursor %= array.length;
            }
        }
		altSearchCounter = 0;

		//if (array[cursor].added_by_id == prev_adder) console.log(i + ": " + array[cursor].added_by_id + " matches " + prev_adder + " but could not find replacement.");
		//if (array[cursor].added_by_id != prev_adder) console.log(i + ": " + array[cursor].added_by_id + " does not match " + prev_adder + " so it was added.");
        // Store the item at the cursor in our batch
        cache[cursor] = true;
        batch.push(array[cursor]);
		prev_adder = array[cursor].added_by_id;
    }

    return batch;
}
/**
 * Returns the date number prefix for a given month day.
 */
function get_month_date_prefix(day) {
    // Ensure we receive a valid day
    if (day < 1 || day > 31) throw new Error('Invalid day');

    // Handle special cases
    if (day >= 11 && day <= 13) return 'th';

    // Return the prefix based on the day
    switch (day % 10) {
        case 1:
            return 'st';
        case 2:
            return 'nd';
        case 3:
            return 'rd';
        default:
            return 'th';
    }
}
