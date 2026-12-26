import type { CodeChallenge, CodeTrack } from "./types";

export const CODE_TRACKS: CodeTrack[] = [
  "Foundations",
  "Strings & Arrays",
  "Hash Maps & Logic",
  "Stacks & Two Pointers",
  "Recursion & Fundamentals",
];

export const CODE_CHALLENGES: CodeChallenge[] = [
  // ── 1. Foundations ──
  {
    id: "fn-fizzbuzz",
    order: 1,
    track: "Foundations",
    difficulty: "easy",
    title: "FizzBuzz Sequence",
    prompt:
      "Return an array of length n for numbers 1..n. Replace multiples of 3 with 'Fizz', multiples of 5 with 'Buzz', multiples of both 3 and 5 with 'FizzBuzz', and other numbers with their string form.",
    functionName: "fizzBuzz",
    starterCode: {
      javascript: "function fizzBuzz(n) {\n  // return an array of strings from 1 to n\n  return [];\n}",
      python: "def fizzBuzz(n):\n    # return a list of strings from 1 to n\n    return []\n",
    },
    referenceSolution: {
      javascript:
        "function fizzBuzz(n) {\n  const out = [];\n  for (let i = 1; i <= n; i++) {\n    if (i % 15 === 0) out.push('FizzBuzz');\n    else if (i % 3 === 0) out.push('Fizz');\n    else if (i % 5 === 0) out.push('Buzz');\n    else out.push(String(i));\n  }\n  return out;\n}",
      python:
        "def fizzBuzz(n):\n    out = []\n    for i in range(1, n + 1):\n        if i % 15 == 0:\n            out.append('FizzBuzz')\n        elif i % 3 == 0:\n            out.append('Fizz')\n        elif i % 5 == 0:\n            out.append('Buzz')\n        else:\n            out.append(str(i))\n    return out\n",
    },
    sampleTests: [
      { args: [3], expected: ["1", "2", "Fizz"] },
      { args: [5], expected: ["1", "2", "Fizz", "4", "Buzz"] },
      { args: [15], expected: ["1", "2", "Fizz", "4", "Buzz", "Fizz", "7", "8", "Fizz", "Buzz", "11", "Fizz", "13", "14", "FizzBuzz"] },
    ],
    hiddenTests: [
      { args: [0], expected: [], label: "Zero length" },
      { args: [1], expected: ["1"], label: "Single item" },
      { args: [6], expected: ["1", "2", "Fizz", "4", "Buzz", "Fizz"] },
    ],
    hints: [
      "Check divisibility by 15 (both 3 and 5) BEFORE checking 3 or 5 individually.",
      "Convert non-matching integers to strings.",
    ],
    complexity: { time: "O(n)", space: "O(n)" },
  },
  {
    id: "fn-palindrome",
    order: 2,
    track: "Foundations",
    difficulty: "easy",
    title: "Valid Palindrome",
    prompt:
      "Return true if string s reads the same forward and backward after converting to lowercase and removing all non-alphanumeric characters.",
    functionName: "isPalindrome",
    starterCode: {
      javascript: "function isPalindrome(s) {\n  // ignore punctuation, spaces, and casing\n  return false;\n}",
      python: "def isPalindrome(s):\n    # ignore punctuation, spaces, and casing\n    return False\n",
    },
    referenceSolution: {
      javascript:
        "function isPalindrome(s) {\n  const clean = s.toLowerCase().replace(/[^a-z0-9]/g, '');\n  let l = 0, r = clean.length - 1;\n  while (l < r) {\n    if (clean[l] !== clean[r]) return false;\n    l++; r--;\n  }\n  return true;\n}",
      python:
        "def isPalindrome(s):\n    clean = ''.join(ch.lower() for ch in s if ch.isalnum())\n    return clean == clean[::-1]\n",
    },
    sampleTests: [
      { args: ["A man, a plan, a canal: Panama"], expected: true },
      { args: ["race a car"], expected: false },
      { args: [" "], expected: true },
    ],
    hiddenTests: [
      { args: [""], expected: true, label: "Empty string" },
      { args: ["0P"], expected: false, label: "Alphanumeric mismatch" },
      { args: ["No 'x' in Nixon"], expected: true },
    ],
    hints: [
      "Normalize the string first by keeping only letters and digits in lowercase.",
      "Use two pointers from both ends (or compare with the reversed string).",
    ],
    complexity: { time: "O(n)", space: "O(n)" },
  },
  {
    id: "fn-leap-year",
    order: 3,
    track: "Foundations",
    difficulty: "easy",
    title: "Leap Year Logic",
    prompt:
      "Return true if year is a Gregorian leap year. Rules: divisible by 4 is a leap year, EXCEPT centuries divisible by 100 are NOT leap years unless also divisible by 400.",
    functionName: "isLeapYear",
    starterCode: {
      javascript: "function isLeapYear(year) {\n  return false;\n}",
      python: "def isLeapYear(year):\n    return False\n",
    },
    referenceSolution: {
      javascript:
        "function isLeapYear(year) {\n  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;\n}",
      python:
        "def isLeapYear(year):\n    return (year % 4 == 0 and year % 100 != 0) or (year % 400 == 0)\n",
    },
    sampleTests: [
      { args: [2024], expected: true },
      { args: [1900], expected: false },
      { args: [2000], expected: true },
    ],
    hiddenTests: [
      { args: [2023], expected: false },
      { args: [2100], expected: false, label: "Century non-leap" },
      { args: [2400], expected: true, label: "400-year leap" },
    ],
    hints: [
      "Combine the rules with boolean logic: (div by 4 AND NOT div by 100) OR (div by 400).",
    ],
    complexity: { time: "O(1)", space: "O(1)" },
  },

  // ── 2. Strings & Arrays ──
  {
    id: "sa-anagram",
    order: 4,
    track: "Strings & Arrays",
    difficulty: "easy",
    title: "Valid Anagram",
    prompt:
      "Return true if strings s and t are anagrams of each other (contain the exact same characters with the exact same frequencies, case-sensitive).",
    functionName: "isAnagram",
    starterCode: {
      javascript: "function isAnagram(s, t) {\n  return false;\n}",
      python: "def isAnagram(s, t):\n    return False\n",
    },
    referenceSolution: {
      javascript:
        "function isAnagram(s, t) {\n  if (s.length !== t.length) return false;\n  const counts = {};\n  for (const ch of s) counts[ch] = (counts[ch] || 0) + 1;\n  for (const ch of t) {\n    if (!counts[ch]) return false;\n    counts[ch]--;\n  }\n  return true;\n}",
      python:
        "def isAnagram(s, t):\n    if len(s) != len(t):\n        return False\n    counts = {}\n    for ch in s:\n        counts[ch] = counts.get(ch, 0) + 1\n    for ch in t:\n        if counts.get(ch, 0) == 0:\n            return False\n        counts[ch] -= 1\n    return True\n",
    },
    sampleTests: [
      { args: ["anagram", "nagaram"], expected: true },
      { args: ["rat", "car"], expected: false },
      { args: ["listen", "silent"], expected: true },
    ],
    hiddenTests: [
      { args: ["", ""], expected: true, label: "Empty strings" },
      { args: ["a", "ab"], expected: false, label: "Different lengths" },
      { args: ["aacc", "ccac"], expected: false, label: "Frequency mismatch" },
    ],
    hints: [
      "Return false immediately if s and t have different lengths.",
      "Count character frequencies with a hash map instead of sorting to achieve O(n) time.",
    ],
    complexity: { time: "O(n)", space: "O(k)" },
  },
  {
    id: "sa-first-unique",
    order: 5,
    track: "Strings & Arrays",
    difficulty: "easy",
    title: "First Non-Repeating Character",
    prompt:
      "Return the 0-based index of the first character in string s that appears exactly once. Return -1 if no unique character exists.",
    functionName: "firstUniqueChar",
    starterCode: {
      javascript: "function firstUniqueChar(s) {\n  return -1;\n}",
      python: "def firstUniqueChar(s):\n    return -1\n",
    },
    referenceSolution: {
      javascript:
        "function firstUniqueChar(s) {\n  const counts = {};\n  for (const ch of s) counts[ch] = (counts[ch] || 0) + 1;\n  for (let i = 0; i < s.length; i++) {\n    if (counts[s[i]] === 1) return i;\n  }\n  return -1;\n}",
      python:
        "def firstUniqueChar(s):\n    counts = {}\n    for ch in s:\n        counts[ch] = counts.get(ch, 0) + 1\n    for i, ch in enumerate(s):\n        if counts[ch] == 1:\n            return i\n    return -1\n",
    },
    sampleTests: [
      { args: ["job20"], expected: 0 },
      { args: ["loveleetcode"], expected: 2 },
      { args: ["aabb"], expected: -1 },
    ],
    hiddenTests: [
      { args: [""], expected: -1, label: "Empty string" },
      { args: ["z"], expected: 0 },
      { args: ["aabbc"], expected: 4 },
    ],
    hints: [
      "Do two linear passes: first count frequencies, then return the first index with count === 1.",
    ],
    complexity: { time: "O(n)", space: "O(k)" },
  },
  {
    id: "sa-unique-order",
    order: 6,
    track: "Strings & Arrays",
    difficulty: "easy",
    title: "Deduplicate Preserving Order",
    prompt:
      "Given an array of values (numbers or strings), return a new array containing only the first occurrence of each element, preserving the original order.",
    functionName: "uniqueInOrder",
    starterCode: {
      javascript: "function uniqueInOrder(arr) {\n  return [];\n}",
      python: "def uniqueInOrder(arr):\n    return []\n",
    },
    referenceSolution: {
      javascript:
        "function uniqueInOrder(arr) {\n  const seen = new Set();\n  const out = [];\n  for (const x of arr) {\n    if (!seen.has(x)) {\n      seen.add(x);\n      out.push(x);\n    }\n  }\n  return out;\n}",
      python:
        "def uniqueInOrder(arr):\n    seen = set()\n    out = []\n    for x in arr:\n        if x not in seen:\n            seen.add(x)\n            out.append(x)\n    return out\n",
    },
    sampleTests: [
      { args: [[3, 1, 2, 1, 3, 4]], expected: [3, 1, 2, 4] },
      { args: [["a", "b", "a", "c"]], expected: ["a", "b", "c"] },
      { args: [[]], expected: [] },
    ],
    hiddenTests: [
      { args: [[1, 1, 1, 1]], expected: [1] },
      { args: [[5, 4, 3, 2, 1]], expected: [5, 4, 3, 2, 1] },
      { args: [["x", "y", "z", "y", "x"]], expected: ["x", "y", "z"] },
    ],
    hints: [
      "Track already-seen elements in a Set for O(1) average lookup.",
    ],
    complexity: { time: "O(n)", space: "O(n)" },
  },
  {
    id: "sa-chunk-array",
    order: 7,
    track: "Strings & Arrays",
    difficulty: "easy",
    title: "Chunk Array",
    prompt:
      "Split array arr into sub-arrays of length size. The final chunk may contain fewer than size elements if arr.length is not divisible by size.",
    functionName: "chunkArray",
    starterCode: {
      javascript: "function chunkArray(arr, size) {\n  return [];\n}",
      python: "def chunkArray(arr, size):\n    return []\n",
    },
    referenceSolution: {
      javascript:
        "function chunkArray(arr, size) {\n  if (size <= 0) return [];\n  const out = [];\n  for (let i = 0; i < arr.length; i += size) {\n    out.push(arr.slice(i, i + size));\n  }\n  return out;\n}",
      python:
        "def chunkArray(arr, size):\n    if size <= 0:\n        return []\n    return [arr[i:i + size] for i in range(0, len(arr), size)]\n",
    },
    sampleTests: [
      { args: [[1, 2, 3, 4, 5], 2], expected: [[1, 2], [3, 4], [5]] },
      { args: [[1, 2, 3, 4], 2], expected: [[1, 2], [3, 4]] },
      { args: [[1, 2], 5], expected: [[1, 2]] },
    ],
    hiddenTests: [
      { args: [[], 3], expected: [], label: "Empty input" },
      { args: [[1, 2, 3], 1], expected: [[1], [2], [3]], label: "Chunk size 1" },
      { args: [[1, 2, 3, 4, 5, 6, 7], 3], expected: [[1, 2, 3], [4, 5, 6], [7]] },
    ],
    hints: [
      "Step your index i by size each iteration (i += size) and slice from i to i + size.",
    ],
    complexity: { time: "O(n)", space: "O(n)" },
  },

  // ── 3. Hash Maps & Logic ──
  {
    id: "hm-two-sum",
    order: 8,
    track: "Hash Maps & Logic",
    difficulty: "easy",
    title: "Two Sum",
    prompt:
      "Given an array of integers nums and an integer target, return the indices [i, j] (i < j) of the two numbers that add up to target. Return [] if no pair exists.",
    functionName: "twoSum",
    starterCode: {
      javascript: "function twoSum(nums, target) {\n  return [];\n}",
      python: "def twoSum(nums, target):\n    return []\n",
    },
    referenceSolution: {
      javascript:
        "function twoSum(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (seen.has(need)) return [seen.get(need), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}",
      python:
        "def twoSum(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n        need = target - x\n        if need in seen:\n            return [seen[need], i]\n        seen[x] = i\n    return []\n",
    },
    sampleTests: [
      { args: [[2, 7, 11, 15], 9], expected: [0, 1] },
      { args: [[3, 2, 4], 6], expected: [1, 2] },
      { args: [[3, 3], 6], expected: [0, 1] },
    ],
    hiddenTests: [
      { args: [[1, 2, 3], 100], expected: [], label: "No solution" },
      { args: [[-3, 4, 3, 90], 0], expected: [0, 2], label: "Negative numbers" },
      { args: [[0, 4, 3, 0], 0], expected: [0, 3], label: "Zeroes" },
    ],
    hints: [
      "Store each seen number's index in a hash map as you iterate.",
      "Before inserting nums[i], check if (target - nums[i]) already exists in the map.",
    ],
    complexity: { time: "O(n)", space: "O(n)" },
  },
  {
    id: "hm-count-frequencies",
    order: 9,
    track: "Hash Maps & Logic",
    difficulty: "easy",
    title: "Frequency Counter",
    prompt:
      "Given an array of strings words, return an object/dict mapping each unique word to the number of times it appears.",
    functionName: "countFrequencies",
    starterCode: {
      javascript: "function countFrequencies(words) {\n  return {};\n}",
      python: "def countFrequencies(words):\n    return {}\n",
    },
    referenceSolution: {
      javascript:
        "function countFrequencies(words) {\n  const freq = {};\n  for (const w of words) freq[w] = (freq[w] || 0) + 1;\n  return freq;\n}",
      python:
        "def countFrequencies(words):\n    freq = {}\n    for w in words:\n        freq[w] = freq.get(w, 0) + 1\n    return freq\n",
    },
    sampleTests: [
      { args: [["go", "js", "go", "py", "js", "go"]], expected: { go: 3, js: 2, py: 1 } },
      { args: [[]], expected: {} },
    ],
    hiddenTests: [
      { args: [["sql"]], expected: { sql: 1 } },
      { args: [["a", "b", "b", "c", "c", "c"]], expected: { a: 1, b: 2, c: 3 } },
    ],
    hints: [
      "Loop through words and increment freq[word] starting from 0 if not present.",
    ],
    complexity: { time: "O(n)", space: "O(k)" },
  },
  {
    id: "hm-group-anagrams",
    order: 10,
    track: "Hash Maps & Logic",
    difficulty: "medium",
    title: "Group Anagrams",
    prompt:
      "Group words that are anagrams of each other. Return an array of arrays (each group sorted alphabetically, and groups ordered by their first word).",
    functionName: "groupAnagrams",
    starterCode: {
      javascript: "function groupAnagrams(words) {\n  return [];\n}",
      python: "def groupAnagrams(words):\n    return []\n",
    },
    referenceSolution: {
      javascript:
        "function groupAnagrams(words) {\n  const groups = new Map();\n  for (const w of words) {\n    const key = w.split('').sort().join('');\n    if (!groups.has(key)) groups.set(key, []);\n    groups.get(key).push(w);\n  }\n  return Array.from(groups.values())\n    .map(g => g.sort())\n    .sort((a, b) => a[0].localeCompare(b[0]));\n}",
      python:
        "def groupAnagrams(words):\n    groups = {}\n    for w in words:\n        key = ''.join(sorted(w))\n        groups.setdefault(key, []).append(w)\n    return sorted([sorted(g) for g in groups.values()], key=lambda g: g[0])\n",
    },
    sampleTests: [
      {
        args: [["eat", "tea", "tan", "ate", "nat", "bat"]],
        expected: [["ate", "eat", "tea"], ["bat"], ["nat", "tan"]],
      },
      { args: [[""]], expected: [[""]] },
    ],
    hiddenTests: [
      { args: [[]], expected: [], label: "Empty list" },
      { args: [["ab", "ba", "cd"]], expected: [["ab", "ba"], ["cd"]] },
    ],
    hints: [
      "Two words are anagrams iff sorting their characters produces the same canonical key.",
      "Sort each group internally and sort the outer list by group[0].",
    ],
    complexity: { time: "O(n * k log k)", space: "O(n * k)" },
  },
  {
    id: "hm-missing-number",
    order: 11,
    track: "Hash Maps & Logic",
    difficulty: "easy",
    title: "Find Missing Number",
    prompt:
      "Given an array nums containing n distinct numbers in the range [0, n], return the single number in that range that is missing from the array.",
    functionName: "missingNumber",
    starterCode: {
      javascript: "function missingNumber(nums) {\n  return 0;\n}",
      python: "def missingNumber(nums):\n    return 0\n",
    },
    referenceSolution: {
      javascript:
        "function missingNumber(nums) {\n  const n = nums.length;\n  const expected = (n * (n + 1)) / 2;\n  const actual = nums.reduce((a, b) => a + b, 0);\n  return expected - actual;\n}",
      python:
        "def missingNumber(nums):\n    n = len(nums)\n    return (n * (n + 1)) // 2 - sum(nums)\n",
    },
    sampleTests: [
      { args: [[3, 0, 1]], expected: 2 },
      { args: [[0, 1]], expected: 2 },
      { args: [[9, 6, 4, 2, 3, 5, 7, 0, 1]], expected: 8 },
    ],
    hiddenTests: [
      { args: [[0]], expected: 1 },
      { args: [[1]], expected: 0 },
      { args: [[1, 2, 3, 4]], expected: 0, label: "Missing zero" },
    ],
    hints: [
      "Gauss sum formula: the sum of 0..n is n * (n + 1) / 2.",
      "Subtract the actual sum of nums to get the missing value in O(1) extra space.",
    ],
    complexity: { time: "O(n)", space: "O(1)" },
  },

  // ── 4. Stacks & Two Pointers ──
  {
    id: "sp-valid-parens",
    order: 12,
    track: "Stacks & Two Pointers",
    difficulty: "easy",
    title: "Valid Parentheses",
    prompt:
      "Given a string s containing only '(', ')', '{', '}', '[', and ']', return true if the brackets are properly nested and closed.",
    functionName: "isValidParentheses",
    starterCode: {
      javascript: "function isValidParentheses(s) {\n  return false;\n}",
      python: "def isValidParentheses(s):\n    return False\n",
    },
    referenceSolution: {
      javascript:
        "function isValidParentheses(s) {\n  const stack = [];\n  const pairs = { ')': '(', '}': '{', ']': '[' };\n  for (const ch of s) {\n    if (ch in pairs) {\n      if (stack.pop() !== pairs[ch]) return false;\n    } else {\n      stack.push(ch);\n    }\n  }\n  return stack.length === 0;\n}",
      python:
        "def isValidParentheses(s):\n    stack = []\n    pairs = {')': '(', '}': '{', ']': '['}\n    for ch in s:\n        if ch in pairs:\n            if not stack or stack.pop() != pairs[ch]:\n                return False\n        else:\n            stack.append(ch)\n    return len(stack) == 0\n",
    },
    sampleTests: [
      { args: ["()[]{}"], expected: true },
      { args: ["([)]"], expected: false },
      { args: ["{[]}"], expected: true },
    ],
    hiddenTests: [
      { args: [""], expected: true, label: "Empty string" },
      { args: ["("], expected: false, label: "Unclosed bracket" },
      { args: [")"], expected: false, label: "Closing first" },
    ],
    hints: [
      "Push opening brackets onto a stack; pop when encountering a closing bracket and verify it matches.",
      "At the end, the stack must be empty.",
    ],
    complexity: { time: "O(n)", space: "O(n)" },
  },
  {
    id: "sp-move-zeroes",
    order: 13,
    track: "Stacks & Two Pointers",
    difficulty: "easy",
    title: "Move Zeroes to End",
    prompt:
      "Return the array with all 0s moved to the end while keeping the relative order of all non-zero elements unchanged.",
    functionName: "moveZeroes",
    starterCode: {
      javascript: "function moveZeroes(nums) {\n  return nums;\n}",
      python: "def moveZeroes(nums):\n    return nums\n",
    },
    referenceSolution: {
      javascript:
        "function moveZeroes(nums) {\n  let write = 0;\n  for (let i = 0; i < nums.length; i++) {\n    if (nums[i] !== 0) {\n      const tmp = nums[write];\n      nums[write] = nums[i];\n      nums[i] = tmp;\n      write++;\n    }\n  }\n  return nums;\n}",
      python:
        "def moveZeroes(nums):\n    write = 0\n    for i in range(len(nums)):\n        if nums[i] != 0:\n            nums[write], nums[i] = nums[i], nums[write]\n            write += 1\n    return nums\n",
    },
    sampleTests: [
      { args: [[0, 1, 0, 3, 12]], expected: [1, 3, 12, 0, 0] },
      { args: [[0]], expected: [0] },
    ],
    hiddenTests: [
      { args: [[1, 2, 3]], expected: [1, 2, 3] },
      { args: [[0, 0, 1]], expected: [1, 0, 0] },
      { args: [[]], expected: [] },
    ],
    hints: [
      "Use a slow write pointer tracking where the next non-zero element should go.",
    ],
    complexity: { time: "O(n)", space: "O(1)" },
  },
  {
    id: "sp-longest-unique",
    order: 14,
    track: "Stacks & Two Pointers",
    difficulty: "medium",
    title: "Longest Substring Without Repeating Chars",
    prompt:
      "Return the length of the longest contiguous substring of s that contains no duplicate characters.",
    functionName: "lengthOfLongestSubstring",
    starterCode: {
      javascript: "function lengthOfLongestSubstring(s) {\n  return 0;\n}",
      python: "def lengthOfLongestSubstring(s):\n    return 0\n",
    },
    referenceSolution: {
      javascript:
        "function lengthOfLongestSubstring(s) {\n  const last = new Map();\n  let left = 0, best = 0;\n  for (let right = 0; right < s.length; right++) {\n    const ch = s[right];\n    if (last.has(ch) && last.get(ch) >= left) {\n      left = last.get(ch) + 1;\n    }\n    last.set(ch, right);\n    best = Math.max(best, right - left + 1);\n  }\n  return best;\n}",
      python:
        "def lengthOfLongestSubstring(s):\n    last = {}\n    left = 0\n    best = 0\n    for right, ch in enumerate(s):\n        if ch in last and last[ch] >= left:\n            left = last[ch] + 1\n        last[ch] = right\n        best = max(best, right - left + 1)\n    return best\n",
    },
    sampleTests: [
      { args: ["abcabcbb"], expected: 3 },
      { args: ["bbbbb"], expected: 1 },
      { args: ["pwwkew"], expected: 3 },
    ],
    hiddenTests: [
      { args: [""], expected: 0, label: "Empty string" },
      { args: ["dvdf"], expected: 3, label: "Overlapping repeat" },
      { args: ["abcdef"], expected: 6 },
    ],
    hints: [
      "Use a sliding window [left, right] and store each character's last seen index in a map.",
      "Only move left forward when last[ch] >= left.",
    ],
    complexity: { time: "O(n)", space: "O(k)" },
  },
  {
    id: "sp-merge-sorted",
    order: 15,
    track: "Stacks & Two Pointers",
    difficulty: "easy",
    title: "Merge Two Sorted Arrays",
    prompt:
      "Given two ascending sorted integer arrays a and b, return a single merged ascending sorted array without calling built-in sort.",
    functionName: "mergeSorted",
    starterCode: {
      javascript: "function mergeSorted(a, b) {\n  return [];\n}",
      python: "def mergeSorted(a, b):\n    return []\n",
    },
    referenceSolution: {
      javascript:
        "function mergeSorted(a, b) {\n  const out = [];\n  let i = 0, j = 0;\n  while (i < a.length && j < b.length) {\n    if (a[i] <= b[j]) out.push(a[i++]);\n    else out.push(b[j++]);\n  }\n  while (i < a.length) out.push(a[i++]);\n  while (j < b.length) out.push(b[j++]);\n  return out;\n}",
      python:
        "def mergeSorted(a, b):\n    out = []\n    i = j = 0\n    while i < len(a) and j < len(b):\n        if a[i] <= b[j]:\n            out.append(a[i])\n            i += 1\n        else:\n            out.append(b[j])\n            j += 1\n    out.extend(a[i:])\n    out.extend(b[j:])\n    return out\n",
    },
    sampleTests: [
      { args: [[1, 3, 5], [2, 4, 6]], expected: [1, 2, 3, 4, 5, 6] },
      { args: [[], [1, 2]], expected: [1, 2] },
    ],
    hiddenTests: [
      { args: [[], []], expected: [] },
      { args: [[1, 2, 2], [2, 3]], expected: [1, 2, 2, 2, 3] },
      { args: [[-5, 0], [-3, 10]], expected: [-5, -3, 0, 10] },
    ],
    hints: [
      "Advance two pointers i and j through a and b, always pushing the smaller element.",
      "Append any remaining tail elements once one array finishes.",
    ],
    complexity: { time: "O(n + m)", space: "O(n + m)" },
  },

  // ── 5. Recursion & Fundamentals ──
  {
    id: "rf-flatten",
    order: 16,
    track: "Recursion & Fundamentals",
    difficulty: "medium",
    title: "Flatten Nested Array",
    prompt:
      "Recursively flatten an arbitrarily nested array of numbers into a single flat 1D array.",
    functionName: "flattenArray",
    starterCode: {
      javascript: "function flattenArray(arr) {\n  return [];\n}",
      python: "def flattenArray(arr):\n    return []\n",
    },
    referenceSolution: {
      javascript:
        "function flattenArray(arr) {\n  const out = [];\n  for (const item of arr) {\n    if (Array.isArray(item)) out.push(...flattenArray(item));\n    else out.push(item);\n  }\n  return out;\n}",
      python:
        "def flattenArray(arr):\n    out = []\n    for item in arr:\n        if isinstance(item, list):\n            out.extend(flattenArray(item))\n        else:\n            out.append(item)\n    return out\n",
    },
    sampleTests: [
      { args: [[1, [2, [3, 4], 5]]], expected: [1, 2, 3, 4, 5] },
      { args: [[[[1]]]], expected: [1] },
    ],
    hiddenTests: [
      { args: [[]], expected: [] },
      { args: [[1, [], [2, []], 3]], expected: [1, 2, 3], label: "Empty nested arrays" },
      { args: [[1, 2, 3]], expected: [1, 2, 3] },
    ],
    hints: [
      "Check if each element is an array/list; if so, recurse and append its flattened items.",
    ],
    complexity: { time: "O(n)", space: "O(d + n)" },
  },
  {
    id: "rf-binary-search",
    order: 17,
    track: "Recursion & Fundamentals",
    difficulty: "easy",
    title: "Binary Search",
    prompt:
      "Given a sorted ascending array nums and an integer target, return the index of target if found, or -1 otherwise, using O(log n) binary search.",
    functionName: "binarySearch",
    starterCode: {
      javascript: "function binarySearch(nums, target) {\n  return -1;\n}",
      python: "def binarySearch(nums, target):\n    return -1\n",
    },
    referenceSolution: {
      javascript:
        "function binarySearch(nums, target) {\n  let l = 0, r = nums.length - 1;\n  while (l <= r) {\n    const mid = Math.floor((l + r) / 2);\n    if (nums[mid] === target) return mid;\n    if (nums[mid] < target) l = mid + 1;\n    else r = mid - 1;\n  }\n  return -1;\n}",
      python:
        "def binarySearch(nums, target):\n    l, r = 0, len(nums) - 1\n    while l <= r:\n        mid = (l + r) // 2\n        if nums[mid] == target:\n            return mid\n        elif nums[mid] < target:\n            l = mid + 1\n        else:\n            r = mid - 1\n    return -1\n",
    },
    sampleTests: [
      { args: [[-1, 0, 3, 5, 9, 12], 9], expected: 4 },
      { args: [[-1, 0, 3, 5, 9, 12], 2], expected: -1 },
    ],
    hiddenTests: [
      { args: [[], 5], expected: -1, label: "Empty array" },
      { args: [[5], 5], expected: 0, label: "Single hit" },
      { args: [[1, 3, 5, 7], 1], expected: 0, label: "First element" },
      { args: [[1, 3, 5, 7], 7], expected: 3, label: "Last element" },
    ],
    hints: [
      "Loop while l <= r, compute mid, and halve the interval each iteration.",
    ],
    complexity: { time: "O(log n)", space: "O(1)" },
  },
  {
    id: "rf-climbing-stairs",
    order: 18,
    track: "Recursion & Fundamentals",
    difficulty: "medium",
    title: "Climbing Stairs (DP Logic)",
    prompt:
      "You are climbing a staircase of n steps. Each time you can climb 1 or 2 steps. Return the number of distinct ways to reach the top.",
    functionName: "climbStairs",
    starterCode: {
      javascript: "function climbStairs(n) {\n  return 0;\n}",
      python: "def climbStairs(n):\n    return 0\n",
    },
    referenceSolution: {
      javascript:
        "function climbStairs(n) {\n  if (n <= 2) return Math.max(0, n);\n  let a = 1, b = 2;\n  for (let i = 3; i <= n; i++) {\n    const next = a + b;\n    a = b;\n    b = next;\n  }\n  return b;\n}",
      python:
        "def climbStairs(n):\n    if n <= 2:\n        return max(0, n)\n    a, b = 1, 2\n    for _ in range(3, n + 1):\n        a, b = b, a + b\n    return b\n",
    },
    sampleTests: [
      { args: [2], expected: 2 },
      { args: [3], expected: 3 },
      { args: [5], expected: 8 },
    ],
    hiddenTests: [
      { args: [1], expected: 1 },
      { args: [10], expected: 89 },
      { args: [20], expected: 10946 },
    ],
    hints: [
      "ways(n) = ways(n - 1) + ways(n - 2), which follows the Fibonacci sequence.",
      "Use two rolling variables (iterative DP) instead of naive recursion to avoid O(2^n) timeout.",
    ],
    complexity: { time: "O(n)", space: "O(1)" },
  },
];

export function getCodeChallengeById(id: string): CodeChallenge | undefined {
  return CODE_CHALLENGES.find((c) => c.id === id);
}
