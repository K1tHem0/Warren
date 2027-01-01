# Warren

Learn subnetting by digging. Every network is a room in the burrow, and every packet is a rabbit looking for the right one.

Live at [warren.k1them0.me](https://warren.k1them0.me). Made by k1them0.

![Warren's front page: a rabbit on the grass above a burrow, where each room is a network](preview.png)

## What it does

- Splits and joins networks, and shows the mask, range and broadcast address of each one
- Shows the address as 32 bits, and lets you move the line between network and machine
- Sends a rabbit to any address, to show which network it belongs to
- Plans a whole place: describe an office or school, and it works out a network for each group
- Gives endless practice questions, each with the working

## Design choices

**The AI never does the maths.** It reads your description and makes a list of networks. Code works out every address, because AI models make mistakes with binary.

**Numbers the AI guessed are marked.** If a number isn't in your description, the page asks you to check it.

**Practice answers are tested two ways.** The tests answer 3,000 random questions with a second method, and both have to agree.

## Run it

You need [Node.js](https://nodejs.org) and a free Cloudflare account.

```
npm test          # run the tests
npm run dev       # run it on your computer (asks you to log in to Cloudflare for the AI)
npm run deploy    # put it online
```

`wrangler.toml` holds the web address the site goes on. Change it if you copy the project.

## Limits

- It covers IPv4 only.
- The burrow holds up to 32 rooms.
- Rooms aren't drawn to scale. A /25 is 32 times the size of a /30, and the /30 would be too small to see.
