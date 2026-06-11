/**
 * Renders the connect button on the landing page with the specified tag and enabled.
 *
 * @param {String} tag
 * @param {Boolean} enabled
 */
function ui_render_connect_button(tag, enabled) {
    const button = document.getElementById('connect_button');
    const classes = button.getAttribute('class');
    button.innerText = tag;
    button.setAttribute('class', `${classes} ${enabled ? '' : 'disabled'}`);
}

/**
 * Renders the "Shuffle & Play" button in the main application with the specified tag and enabled.
 *
 * @param {String} tag
 * @param {Boolean} enabled
 */
function ui_render_play_button(tag, enabled = true) {
    const button = document.getElementById('play_button');
    button.innerText = tag;
    button.disabled = !enabled;
    button.classList[enabled ? 'remove' : 'add']('disabled');
}

/**
 * Renders the "Save Results" button in the main application with the specified tag, enabled and display.
 *
 * @param {String} tag
 * @param {Boolean} enabled
 * @param {Boolean} display
 */
function ui_render_save_button(tag, enabled = true, display = true) {
    const button = document.getElementById('save_results');
    button.innerText = tag;
    button.disabled = !enabled;
    button.classList[enabled ? 'remove' : 'add']('disabled');
    button.display = !display;
    button.style.display = display ? '' : 'none';
}

/**
 * Renders the application message under the play button with specified content.
 *
 * @param {String} content
 * @param {Boolean} enabled
 */
function ui_render_application_message(content, enabled = true) {
    const text = document.getElementById('application_message');
    text.innerHTML = content;
    text.setAttribute('style', enabled ? '' : 'display: none');
}

function ui_render_song_rating(track_id, weight = TRACK_WEIGHT_MIN) {
    return `
        <div class="song-rating" data-track-id="${track_id}">
            ${Array.from({ length: TRACK_WEIGHT_MAX }, (_, i) => {
                const star = i + 1;
                return `<button type="button" class="song-rating-star ${
                    star <= weight ? 'active' : ''
                }" data-star="${star}" aria-label="Rate ${star} out of ${TRACK_WEIGHT_MAX}">★</button>`;
            }).join('')}
        </div>`;
}

function ui_render_queued_songs(songs, is_premium) {
    // Render the queued tracks into the results container
    document.getElementById('shuffle_results').innerHTML = songs
        .map(({ id, index, name, artists, image, release_date, weight }) => {
            const [year, month, day] = release_date.split('-');
            const released_on = `${MONTH_NAMES[month - 1]} ${day}, ${year}`;
            const rating = weight ?? get_track_weight(id);
            return `
                <div class="row mt-3">
                    <div track-id="${id}" class="song-element ${is_premium ? 'playable' : ''}">
                        ${image ? `<img class="song-image" src="${image}" />` : ''}
                        <div class="song-details">
                            <p class="song-title">
                                #${index + 1} - ${name}
                                <br />
                                <strong class="song-subtitle">${artists.join(', ')} - Released On ${released_on}</strong>
                            </p>
                            ${ui_render_song_rating(id, rating)}
                        </div>
                        <div class="song-action-play"></div>
                    </div>
                </div>`;
        })
        .join('\n');

    // Show the shuffle results container
    document.getElementById('shuffle_results_container').setAttribute('style', '');
}

/**
 * Binds click listeners to song rating controls in the shuffle results.
 */
function bind_rating_listeners() {
    const ratings = document.querySelectorAll('.song-rating');
    for (const rating of ratings) {
        const track_id = rating.dataset.trackId;
        const stars = rating.querySelectorAll('.song-rating-star');

        for (const star of stars) {
            star.addEventListener('click', (event) => {
                event.stopPropagation();
                const weight = Number(star.dataset.star);
                set_track_weight(track_id, weight);

                for (const button of stars) {
                    button.classList.toggle('active', Number(button.dataset.star) <= weight);
                }
            });
        }
    }
}
