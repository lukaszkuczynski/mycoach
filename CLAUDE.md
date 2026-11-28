# Goal
App should be the smart activity coach and advisor. It will use data from Garmin API to track my current activities and give recommendations on my health.

# Stack
App should be purely Typescript. It should have backend and frontend separate folders.
Let the backend be based on express, frontend on react. 

# Used APIs
Garmin API that can be used can be retrieved from https://developer.garmin.com/gc-developer-program/personal/swagger-docs/.
you may use client from garmin https://github.com/garmin/connect-personal-api-python

# Exception: Python
Python is allowed for the Garmin adapter only (`garmin-service/`), which wraps the Garmin Python client. Everything else stays TypeScript.

# UI
frontend should be in light blue and gray colours.
Suggested font would be courier or any mono-spaced font.
