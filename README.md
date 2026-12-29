# Lakshya 5.0 Website

Official website for Lakshya 5.0, IIT Indore's flagship sports festival.

---

## Overview

Lakshya 5.0 is the annual sports festival of IIT Indore, bringing together athletes, competitors, and enthusiasts from institutions across the country.

This repository contains the development of the official Lakshya 5.0 website.

---

## Tech Stack

### Frontend

* React
* TypeScript
* Vite
* Tailwind CSS
* React Router DOM
* Framer Motion
* GSAP
* Lenis
* Three.js

### Backend (Planned)

* Node.js
* Express
* Socket.IO

---

## Website Pages

* Home
* Legacy
* Sports & Activities
* Gallery
* Team
* Sponsors
* Live

---

## Current Development Status

### Completed

* Repository Setup
* Frontend Initialization
* Project Structure
* Routing Architecture
* Page Scaffolding

### In Progress

* Design System
* Navbar & Footer
* Home Page Development
* Legacy Experience

### Planned

* Gallery
* Team
* Sponsors
* Live Match Center
* Real-Time Score Updates

---

## Project Structure

```text
frontend/
│
├── src/
│   ├── pages/
│   ├── components/
│   ├── assets/
│   ├── data/
│   ├── hooks/
│   ├── routes/
│   ├── styles/
│   └── utils/
│
└── package.json

backend/
│
└── (planned)
```

---

## Development Workflow

### Create a Feature Branch

```bash
git checkout -b feature/your-feature-name
```

### Commit Changes

```bash
git add .
git commit -m "Meaningful commit message"
```

### Push Branch

```bash
git push origin feature/your-feature-name
```

### Create Pull Request

Open a Pull Request before merging into `main`.

---

## Development Philosophy

The goal is not to build a traditional event website.

Lakshya 5.0 aims to deliver a cinematic, modern, and immersive web experience inspired by:

* Energy
* Motion
* Competition
* Legacy
* Fire

---

## Live sports and festival management

Phase 3 includes the public live festival, protected scorekeeper portal, Head dashboard, and CSV/XLSX imports. See [the Phase 3 operations and verification guide](backend/PHASE3.md) for demo credentials, setup, routes, templates, testing and deployment requirements.

For live festival administration, local startup, storage and recovery, see [the real operations runbook](backend/OPERATIONS.md).
