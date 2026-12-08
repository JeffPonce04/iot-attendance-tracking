<?php

use Illuminate\Support\Facades\Schedule;

// Device online/offline status is derived from last_seen_at when queried.
// No background scheduler is required for the basic deployment.
